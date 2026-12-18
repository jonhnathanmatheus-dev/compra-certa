import { useMemo, useState } from 'react';
import type { ListItem, PriceEntry, PriceSource, Store, Unit } from '../core/types';
import { bestOffer, effectiveValidTo } from '../core/pricing';
import { fmtDate } from '../core/dates';
import { fmtQty, money, unitPrice, baseOf } from '../core/units';
import { setState, uid, useStore } from '../store';
import { Badge, Field, Seg, Sheet, Switch, numStr, parseNum } from './common';
import { atualizarAuto, useAuto, useAutoStatus } from '../auto';

const SOURCES: Array<[PriceSource, string]> = [['CONFIRMADO', 'Vi na loja / nota'], ['ENCARTE', 'Encarte'], ['ONLINE', 'Loja online'], ['IFOOD', 'iFood / app']];

export function Precos({ today, prices }: { today: string; prices: PriceEntry[] }) {
  const s = useStore((x) => x);
  const stores = useMemo(() => {
    const act = s.stores.filter((x) => x.active);
    const d = (x: Store) => s.travel[`casa>${x.id}`]?.km ?? 999;
    return act.sort((a, b) => (a.kind === b.kind ? d(a) - d(b) : a.kind === 'loja' ? -1 : 1));
  }, [s.stores, s.travel]);
  const [sid, setSid] = useState<string>('');
  const store = stores.find((x) => x.id === sid) ?? stores[0];
  const [edit, setEdit] = useState<ListItem | null>(null);
  const [only, setOnly] = useState<'todos' | 'sem'>('todos');

  if (!store) {
    return <div className="card empty"><div className="big">🏪</div><p>Ative pelo menos um mercado na aba <strong>Local</strong> para digitar preços.</p></div>;
  }
  const items = s.items.filter((i) => i.checked || i.urgent);
  const rows = items.map((i) => {
    const entries = prices.filter((p) => p.itemId === i.id && p.storeId === store.id);
    const o = entries.length ? bestOffer(i, entries, today, s.settings).offer : null;
    return { i, o, n: entries.length };
  }).filter((r) => only === 'todos' || !r.o);
  const withPrice = items.filter((i) => prices.some((p) => p.itemId === i.id && p.storeId === store.id)).length;

  return (
    <>
      <AutoCard stores={stores} />
      <div className="scroll-x">
        {stores.map((x) => (
          <button key={x.id} className={`chip ${x.id === store.id ? 'on' : ''}`} onClick={() => setSid(x.id)}>{x.name}{stores.filter((o) => o.name === x.name).length > 1 && s.travel[`casa>${x.id}`] ? ` · ${s.travel[`casa>${x.id}`].km.toFixed(1).replace('.', ',')} km` : ''}</button>
        ))}
      </div>
      <div className="card">
        <div className="row">
          <div className="grow"><h2 style={{ margin: 0 }}>{store.name}</h2><div className="small muted">{withPrice} de {items.length} itens com preço aqui</div></div>
        </div>
        <div style={{ marginTop: 12 }}><Seg value={only} options={[['todos', 'Todos'], ['sem', 'Só sem preço']]} onChange={setOnly} /></div>
      </div>
      <div className="card" style={{ paddingTop: 6 }}>
        <ul className="list">
          {rows.map(({ i, o, n }) => (
            <li key={i.id} className="item" onClick={() => setEdit(i)} style={{ cursor: 'pointer' }}>
              <div className="grow">
                <div className="name">{i.name}</div>
                <div className="meta">
                  {fmtQty(i.qty, i.unit)}
                  {o ? <> · <Badge s={o.entry.source} /> {fmtDate(o.entry.seenAt)}{effectiveValidTo(o.entry) ? ` até ${fmtDate(effectiveValidTo(o.entry))}` : ''} · {money(unitPrice(o.entry.price, o.entry.packSize, o.entry.packUnit))}/{baseOf(o.entry.packUnit)}</> : n ? ' · preço fora da validade hoje' : ''}
                </div>
              </div>
              <span className={o ? 'price' : 'small muted'}>{o ? money(o.cost) : 'sem preço'}</span>
            </li>
          ))}
        </ul>
      </div>
      {edit && <PriceSheet key={edit.id + store.id} item={edit} store={store} today={today} prices={prices} onClose={() => setEdit(null)} />}
    </>
  );
}

function PriceSheet({ item, store, today, prices, onClose }: { item: ListItem; store: Store; today: string; prices: PriceEntry[]; onClose: () => void }) {
  const all = useStore((s) => s.prices);
  const history = all.filter((p) => p.itemId === item.id && p.storeId === store.id).sort((a, b) => (a.seenAt < b.seenAt ? 1 : -1));
  const autos = prices.filter((p) => p.auto && p.itemId === item.id && p.storeId === store.id).sort((a, b) => a.price / a.packSize - b.price / b.packSize);
  const last = history[0];
  const defUnit: Unit = item.unit === 'g' ? 'g' : item.unit === 'ml' ? 'ml' : item.unit;
  const [f, setF] = useState({
    price: '', brand: last?.brand ?? '', packSize: numStr(last?.packSize ?? (item.unit === 'un' ? 1 : item.qty)), packUnit: (last?.packUnit ?? defUnit) as Unit,
    soldByWeight: last?.soldByWeight ?? false, source: (store.kind === 'entrega' ? 'IFOOD' : 'CONFIRMADO') as PriceSource,
    seenAt: today, validFrom: '', validTo: '', wsMin: '', wsPrice: '', limit: '', card: false, ref: '',
  });
  const [err, setErr] = useState('');
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });

  const save = () => {
    const price = parseNum(f.price), pack = parseNum(f.packSize);
    if (price == null || price <= 0) return setErr('Informe o preço.');
    if (pack == null || pack <= 0) return setErr('Informe o tamanho da embalagem.');
    if (baseOf(f.packUnit) !== baseOf(item.unit)) return setErr(`A embalagem precisa ser em ${baseOf(item.unit)} (como o item da lista).`);
    if (f.source === 'ENCARTE' && !f.validTo) return setErr('Encarte precisa da data final da validade.');
    const wsMin = parseNum(f.wsMin), wsPrice = parseNum(f.wsPrice), limit = parseNum(f.limit);
    const e: PriceEntry = {
      id: uid(), itemId: item.id, storeId: store.id, brand: f.brand.trim() || undefined, packSize: pack, packUnit: f.packUnit,
      soldByWeight: f.soldByWeight || undefined, price, source: f.source, seenAt: f.seenAt || today,
      validFrom: f.validFrom || undefined, validTo: f.validTo || undefined,
      wholesale: wsMin && wsPrice ? { minQty: wsMin, price: wsPrice } : undefined,
      limitPerCustomer: limit || undefined, requiresCard: f.card || undefined, sourceRef: f.ref.trim() || undefined,
    };
    setState((s) => ({ ...s, prices: [...s.prices, e] }));
    onClose();
  };

  return (
    <Sheet open onClose={onClose}>
      <h2>{item.name}</h2>
      <p className="small muted" style={{ marginTop: -6 }}>{store.name} · lista: {fmtQty(item.qty, item.unit)}</p>
      {autos.length > 0 && (
        <>
          <h3 style={{ marginTop: 4 }}>Preços automáticos de hoje</h3>
          <ul className="list">
            {autos.map((p) => (
              <li className="item" key={p.id}>
                <div className="grow">
                  <div className="name" style={{ fontSize: 14 }}>{p.label}</div>
                  <div className="meta"><Badge s={p.source} /> {fmtDate(p.seenAt)}{effectiveValidTo(p) && p.source === 'ENCARTE' ? ` até ${fmtDate(effectiveValidTo(p))}` : ''} · {p.soldByWeight ? 'por kg' : fmtQty(p.packSize, p.packUnit)} · {money(unitPrice(p.price, p.packSize, p.packUnit))}/{baseOf(p.packUnit)}{p.requiresCard ? ' · com cartão' : ''}{p.wholesale ? ` · atacado ${p.wholesale.minQty}+ por ${money(p.wholesale.price)}` : ''}{p.limitPerCustomer ? ` · limite ${p.limitPerCustomer}` : ''}</div>
                  {p.link && <a className="small" href={p.link} target="_blank" rel="noreferrer">{p.source === 'ENCARTE' ? 'ver página do encarte' : 'ver no site'}</a>}
                </div>
                <span className="price">{money(p.price)}</span>
              </li>
            ))}
          </ul>
          <p className="small muted">O plano usa o mais vantajoso para a quantidade da lista. Viu outro preço na loja? Digite abaixo: o seu vale mais que o automático.</p>
        </>
      )}
      <div className="row">
        <Field label="Preço (R$)"><input className="input" inputMode="decimal" autoFocus value={f.price} onChange={(e) => set({ price: e.target.value })} placeholder="0,00" /></Field>
        <Field label="Marca"><input className="input" value={f.brand} onChange={(e) => set({ brand: e.target.value })} /></Field>
      </div>
      <div className="row">
        <Field label="Embalagem"><input className="input" inputMode="decimal" value={f.packSize} onChange={(e) => set({ packSize: e.target.value })} /></Field>
        <Field label="Unidade">
          <select className="input" value={f.packUnit} onChange={(e) => set({ packUnit: e.target.value as Unit })}>
            {(['un', 'kg', 'g', 'L', 'ml'] as Unit[]).map((u) => <option key={u}>{u}</option>)}
          </select>
        </Field>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <div className="grow small">Vendido por peso (paga só o que levar)</div>
        <Switch on={f.soldByWeight} onChange={(v) => set({ soldByWeight: v })} label="Por peso" />
      </div>
      <Field label="Onde viu"><Seg value={f.source} options={SOURCES} onChange={(v) => set({ source: v })} /></Field>
      <div className="row">
        <Field label="Visto em"><input className="input" type="date" value={f.seenAt} onChange={(e) => set({ seenAt: e.target.value })} /></Field>
        <Field label="Válido até"><input className="input" type="date" value={f.validTo} onChange={(e) => set({ validTo: e.target.value })} /></Field>
      </div>
      <details>
        <summary className="small" style={{ padding: '8px 0', fontWeight: 650 }}>Mais: atacado, limite, cartão, link</summary>
        <div className="row">
          <Field label="Atacado a partir de (un)"><input className="input" inputMode="numeric" value={f.wsMin} onChange={(e) => set({ wsMin: e.target.value })} /></Field>
          <Field label="Preço no atacado"><input className="input" inputMode="decimal" value={f.wsPrice} onChange={(e) => set({ wsPrice: e.target.value })} /></Field>
        </div>
        <div className="row">
          <Field label="Limite por cliente"><input className="input" inputMode="numeric" value={f.limit} onChange={(e) => set({ limit: e.target.value })} /></Field>
          <Field label="Válido a partir de"><input className="input" type="date" value={f.validFrom} onChange={(e) => set({ validFrom: e.target.value })} /></Field>
        </div>
        <div className="row" style={{ marginBottom: 12 }}>
          <div className="grow small">Só com cartão ou app da loja</div>
          <Switch on={f.card} onChange={(v) => set({ card: v })} label="Exige cartão" />
        </div>
        <Field label="Fonte para conferir (link, nome do encarte, nota)"><input className="input" value={f.ref} onChange={(e) => set({ ref: e.target.value })} /></Field>
      </details>
      {err && <div className="alert urgent">{err}</div>}
      <button className="btn block" style={{ marginTop: 12 }} onClick={save}>Salvar preço</button>

      {history.length > 0 && (
        <>
          <h3>Histórico aqui</h3>
          <ul className="list">
            {history.map((p) => (
              <li className="item" key={p.id}>
                <div className="grow">
                  <div className="meta"><Badge s={p.source} /> {fmtDate(p.seenAt)}{effectiveValidTo(p) ? ` até ${fmtDate(effectiveValidTo(p))}` : ''} · {fmtQty(p.packSize, p.packUnit)}{p.brand ? ` · ${p.brand}` : ''}{p.requiresCard ? ' · com cartão' : ''}{p.wholesale ? ` · atacado ${p.wholesale.minQty}+ por ${money(p.wholesale.price)}` : ''}{p.limitPerCustomer ? ` · limite ${p.limitPerCustomer}` : ''}</div>
                  {p.sourceRef && (/^https?:/.test(p.sourceRef) ? <a className="small" href={p.sourceRef} target="_blank" rel="noreferrer">conferir na fonte</a> : <div className="small muted">{p.sourceRef}</div>)}
                </div>
                <span className="price">{money(p.price)}</span>
                <button className="btn ghost" style={{ minHeight: 40, padding: '0 12px' }} aria-label="Apagar preço" onClick={() => setState((s) => ({ ...s, prices: s.prices.filter((x) => x.id !== p.id) }))}>×</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}

function AutoCard({ stores }: { stores: Store[] }) {
  const d = useAuto();
  const st = useAutoStatus();
  const chains = new Set(stores.map((x) => x.chain).filter(Boolean));
  const redes = d ? Object.entries(d.redes) : [];
  const quando = d ? new Date(d.geradoEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <div className="card">
      <div className="row">
        <div className="grow">
          <h2 style={{ margin: 0 }}>Preços automáticos</h2>
          <div className="small muted">{d ? `Atualizados ${quando} · 1 vez por dia` : st === 'baixando' ? 'Baixando…' : 'Ainda não baixados'}{d?.regiao ? ` · ${d.regiao}` : ''}</div>
        </div>
        <button className="btn ghost" style={{ minHeight: 40, padding: '0 12px' }} onClick={() => atualizarAuto(true)} aria-label="Atualizar agora">{st === 'baixando' ? '…' : '↻'}</button>
      </div>
      {redes.length > 0 && (
        <ul className="list" style={{ marginTop: 8 }}>
          {redes.map(([nome, r]) => (
            <li className="item" key={nome} style={{ padding: '6px 0' }}>
              <div className="grow">
                <strong>{nome}</strong> <Badge s={r.tipo} />
                <div className="small muted">
                  {r.dia ? `${Object.keys(r.itens ?? {}).length} itens · ${fmtDate(r.dia)}` : 'sem preços ainda'}
                  {!r.ok && r.erro ? ` · ${r.erro}` : ''}
                  {!chains.has(nome) ? ' · nenhum mercado desta rede ativo' : ''}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

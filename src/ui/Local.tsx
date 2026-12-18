import { useCallback, useState } from 'react';
import type { Place, Store } from '../core/types';
import { findStores, placeFromAddress, placeFromCep, placeFromGps, travelMatrix, chainOf } from '../services/geo';
import { haversineKm } from '../core/geo';
import { setState, uid, useStore, getState } from '../store';
import { Field, Icon, Seg, Sheet, Switch, numStr, parseNum } from './common';
import { Mapa } from './Mapa';
import { parseHours } from '../core/hours';

export async function refreshTravel() {
  const s = getState();
  if (!s.home) return;
  const act = s.stores.filter((x) => x.active && x.kind === 'loja');
  const key = `${s.home.lat.toFixed(5)},${s.home.lon.toFixed(5)}|${act.map((x) => x.id).sort().join(',')}`;
  if (key === s.travelKey) return;
  const m = await travelMatrix(s.home, act);
  setState((x) => ({ ...x, travel: m, travelKey: key }));
}

export function Local() {
  const s = useStore((x) => x);
  const [cep, setCep] = useState(s.home?.cep ?? '');
  const [addr, setAddr] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState<Store | null>(null);
  const [filter, setFilter] = useState<'todos' | 'ativos'>('ativos');

  const run = async (label: string, fn: () => Promise<void>) => {
    setErr(''); setBusy(label);
    try { await fn(); } catch (e: any) { setErr(e?.message ?? 'Algo deu errado.'); } finally { setBusy(''); }
  };

  const setPlace = async (p: Place) => {
    setState((x) => ({ ...x, home: p, travelKey: '' }));
    await searchStores(p, getState().settings.radiusKm);
  };

  const searchStores = async (p: Place, radius: number) => {
    setBusy('Buscando mercados no mapa…');
    const { stores, source } = await findStores(p, radius);
    setState((x) => {
      const old = new Map(x.stores.map((o) => [o.id, o]));
      const fresh = stores.map((n) => (old.has(n.id) ? { ...n, ...old.get(n.id)!, lat: n.lat, lon: n.lon } : n));
      const keep = x.stores.filter((o) => o.origin === 'manual' || (!fresh.some((f) => f.id === o.id) && x.prices.some((pr) => pr.storeId === o.id)));
      return { ...x, stores: [...fresh, ...keep.filter((k) => !fresh.some((f) => f.id === k.id))], storesSource: source, travelKey: '' };
    });
    setBusy('Calculando distâncias de carro…');
    await refreshTravel();
  };

  const onPick = useCallback((st: Store) => setEdit(st), []);
  const home = s.home;
  const dist = (x: Store) => s.travel[`casa>${x.id}`] ?? (home ? { km: haversineKm(home.lat, home.lon, x.lat, x.lon), min: NaN, approx: true } : null);
  const shown = s.stores
    .filter((x) => filter === 'todos' || x.active)
    .filter((x) => x.kind === 'entrega' || !home || haversineKm(home.lat, home.lon, x.lat, x.lon) <= s.settings.radiusKm + 0.01)
    .sort((a, b) => (a.kind !== b.kind ? (a.kind === 'loja' ? -1 : 1) : (dist(a)?.km ?? 0) - (dist(b)?.km ?? 0)));
  const toggle = (id: string, v: boolean) => { setState((x) => ({ ...x, stores: x.stores.map((o) => (o.id === id ? { ...o, active: v } : o)) })); refreshTravel(); };

  return (
    <>
      <div className="card">
        <h2>Onde estou</h2>
        {home && <p className="small" style={{ marginTop: -4 }}><strong>{home.label}</strong></p>}
        <div className="row">
          <input className="input grow" inputMode="numeric" placeholder="CEP" value={cep} onChange={(e) => setCep(e.target.value)} aria-label="CEP" />
          <button className="btn" disabled={!!busy} onClick={() => run('Procurando CEP…', async () => setPlace(await placeFromCep(cep)))}>Usar CEP</button>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <input className="input grow" placeholder="ou endereço (rua, bairro, cidade)" value={addr} onChange={(e) => setAddr(e.target.value)} aria-label="Endereço" />
          <button className="btn ghost" disabled={!!busy || !addr.trim()} onClick={() => run('Procurando endereço…', async () => setPlace(await placeFromAddress(addr)))}>Buscar</button>
        </div>
        <button className="btn ghost block" style={{ marginTop: 10 }} disabled={!!busy} onClick={() => run('Pegando sua localização…', async () => setPlace(await placeFromGps()))}>
          {Icon.gps} Usar minha localização agora
        </button>
        <div style={{ marginTop: 14 }}>
          <div className="row"><span className="grow small"><strong>Raio: {s.settings.radiusKm} km</strong></span></div>
          <input type="range" min={1} max={20} step={1} value={s.settings.radiusKm} style={{ width: '100%' }} aria-label="Raio em km"
            onChange={(e) => setState((x) => ({ ...x, settings: { ...x.settings, radiusKm: Number(e.target.value) } }))}
            onPointerUp={() => home && run('', () => searchStores(home, getState().settings.radiusKm))} />
        </div>
        {busy && <div className="small muted" style={{ marginTop: 6 }}>{busy}</div>}
        {err && <div className="alert urgent">{err}</div>}
      </div>

      {home && (
        <div className="card">
          <div className="row">
            <h2 className="grow" style={{ margin: 0 }}>Mercados</h2>
            <button className="btn ghost small" style={{ minHeight: 40 }} disabled={!!busy} onClick={() => run('', () => searchStores(home, s.settings.radiusKm))}>Atualizar</button>
          </div>
          <Mapa home={home} stores={shown} radiusKm={s.settings.radiusKm} onPick={onPick} />
          {s.storesSource && <p className="small muted" style={{ marginTop: 0 }}>Fonte: {s.storesSource}. As grandes redes já vêm ativas. Em “Todos”, ative os outros que vocês frequentam.</p>}
          <Seg value={filter} options={[['ativos', `Ativos (${s.stores.filter((x) => x.active).length})`], ['todos', `Todos (${s.stores.length})`]]} onChange={setFilter} />
          <ul className="list" style={{ marginTop: 8 }}>
            {shown.map((x) => {
              const d = dist(x);
              const known = parseHours(x.hours) !== null;
              return (
                <li key={x.id} className="item">
                  <div className="grow" onClick={() => setEdit(x)} style={{ cursor: 'pointer' }}>
                    <div className="name">{x.name}{x.kind === 'entrega' && <span className="badge b-IFOOD" style={{ marginLeft: 6 }}>ENTREGA</span>}</div>
                    <div className="meta">
                      {x.kind === 'entrega' ? `taxas R$ ${numStr((x.deliveryFee ?? 0) + (x.serviceFee ?? 0))}` : d ? `${d.km.toFixed(1).replace('.', ',')} km${Number.isFinite(d.min) ? ` · ${Math.round(d.min)} min de carro` : ''}${d.approx ? ' (aprox.)' : ''}` : ''}
                      {x.address && ` · ${x.address.split(',')[0]}`}
                    </div>
                    {x.kind === 'loja' && (
                      <div className="meta">
                        {x.hoursConfirmed ? <span className="tag ok">{x.hours}</span> : known ? <span className="tag">{x.hours} · confirme</span> : <span className="tag">horário: confirme antes de ir</span>}
                      </div>
                    )}
                  </div>
                  <Switch on={x.active} onChange={(v) => toggle(x.id, v)} label={`Ativar ${x.name}`} />
                </li>
              );
            })}
          </ul>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn ghost grow small" onClick={() => setEdit({ id: '', name: '', lat: home.lat, lon: home.lon, active: true, kind: 'loja', origin: 'manual' })}>+ Mercado</button>
            <button className="btn ghost grow small" onClick={() => setEdit({ id: '', name: 'iFood Mercado', lat: home.lat, lon: home.lon, active: true, kind: 'entrega', origin: 'manual', deliveryFee: 0, serviceFee: 0 })}>+ App de entrega</button>
          </div>
        </div>
      )}
      {edit && <StoreSheet key={edit.id || 'novo' + edit.kind} st={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function StoreSheet({ st, onClose }: { st: Store; onClose: () => void }) {
  const [d, setD] = useState(st);
  const [addr, setAddr] = useState(st.address ?? '');
  const [fee, setFee] = useState(numStr(st.deliveryFee)); const [svc, setSvc] = useState(numStr(st.serviceFee));
  const [err, setErr] = useState('');
  const isNew = !st.id;
  const save = async () => {
    if (!d.name.trim()) return setErr('Dê um nome.');
    let v: Store = { ...d, name: d.name.trim(), chain: chainOf(d.name), address: addr.trim() || undefined };
    if (v.kind === 'entrega') v = { ...v, deliveryFee: parseNum(fee) ?? 0, serviceFee: parseNum(svc) ?? 0 };
    if (v.kind === 'loja' && addr.trim() && (isNew || addr !== st.address)) {
      try { const p = await placeFromAddress(addr); v = { ...v, lat: p.lat, lon: p.lon }; } catch { return setErr('Não achei esse endereço no mapa.'); }
    } else if (v.kind === 'loja' && isNew) return setErr('Informe o endereço do mercado.');
    if (isNew) v.id = uid();
    setState((x) => ({ ...x, stores: isNew ? [...x.stores, v] : x.stores.map((o) => (o.id === v.id ? v : o)), travelKey: '' }));
    refreshTravel();
    onClose();
  };
  const hoursOk = !d.hours || parseHours(d.hours) !== null;
  return (
    <Sheet open onClose={onClose}>
      <h2>{isNew ? (d.kind === 'entrega' ? 'Novo app de entrega' : 'Novo mercado') : 'Corrigir mercado'}</h2>
      <Field label="Nome"><input className="input" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
      {d.kind === 'loja' ? (
        <>
          <Field label="Endereço"><input className="input" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="rua, número, bairro" /></Field>
          <Field label="Horário (ex.: Mo-Sa 08:00-22:00; Su 08:00-18:00)"><input className="input" value={d.hours ?? ''} onChange={(e) => setD({ ...d, hours: e.target.value || undefined })} /></Field>
          {!hoursOk && <div className="alert">Não entendi esse horário; ele vai aparecer como “confirme antes de ir”.</div>}
          <div className="row" style={{ margin: '6px 0 14px' }}>
            <div className="grow small">Horário confirmado por nós</div>
            <Switch on={!!d.hoursConfirmed} onChange={(v) => setD({ ...d, hoursConfirmed: v })} label="Horário confirmado" />
          </div>
        </>
      ) : (
        <div className="row">
          <Field label="Taxa de entrega (R$)"><input className="input" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} /></Field>
          <Field label="Taxa de serviço (R$)"><input className="input" inputMode="decimal" value={svc} onChange={(e) => setSvc(e.target.value)} /></Field>
        </div>
      )}
      {err && <div className="alert urgent">{err}</div>}
      <button className="btn block" style={{ marginTop: 8 }} onClick={save}>Salvar</button>
      {!isNew && st.origin === 'manual' && (
        <button className="btn danger block" style={{ marginTop: 10 }} onClick={() => { setState((x) => ({ ...x, stores: x.stores.filter((o) => o.id !== st.id), prices: x.prices.filter((p) => p.storeId !== st.id) })); onClose(); }}>Remover</button>
      )}
    </Sheet>
  );
}

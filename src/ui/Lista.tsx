import { useMemo, useState } from 'react';
import type { ListItem, Unit } from '../core/types';
import { CATEGORIES } from '../data/produtos';
import { fmtQty } from '../core/units';
import { setState, uid, useStore } from '../store';
import { Check, Field, Icon, Seg, Sheet, Switch, numStr, parseNum } from './common';

const UNITS: Unit[] = ['un', 'kg', 'g', 'L', 'ml'];
const monthKey = () => new Date().toISOString().slice(0, 7);
const monthName = (k: string) => new Date(`${k}-15`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

const update = (id: string, patch: Partial<ListItem>) =>
  setState((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));

export function Lista() {
  const items = useStore((s) => s.items);
  const archive = useStore((s) => s.archive);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<ListItem | null>(null);
  const [msg, setMsg] = useState('');

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
    return t ? items.filter((i) => i.name.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').includes(t)) : items;
  }, [items, q]);
  const groups = CATEGORIES.map((c) => [c, filtered.filter((i) => i.category === c)] as const).filter(([, l]) => l.length);
  const checked = items.filter((i) => i.checked).length;
  const urgent = items.filter((i) => i.urgent).length;

  const saveMonth = () => {
    const k = monthKey();
    setState((s) => ({ ...s, archive: [{ month: k, items: s.items }, ...s.archive.filter((a) => a.month !== k)].slice(0, 24) }));
    setMsg(`Lista de ${monthName(k)} guardada.`);
  };
  const prev = archive.find((a) => a.month !== monthKey()) ?? archive[0];
  const repeat = () => {
    if (!prev) return;
    setState((s) => {
      const old = new Map(prev.items.map((i) => [i.id, i]));
      const merged = s.items.map((i) => (old.has(i.id) ? { ...i, qty: old.get(i.id)!.qty, unit: old.get(i.id)!.unit, checked: old.get(i.id)!.checked, urgent: false } : { ...i, checked: false }));
      const extra = prev.items.filter((i) => !s.items.some((x) => x.id === i.id)).map((i) => ({ ...i, urgent: false }));
      return { ...s, items: [...merged, ...extra] };
    });
    setMsg(`Lista de ${monthName(prev.month)} repetida.`);
  };

  const newItem = () => {
    const name = q.trim();
    setEdit({ id: '', name, category: 'Outros', qty: 1, unit: 'un', brandMode: 'troca', urgent: false, checked: true });
  };

  return (
    <>
      <div className="card">
        <div className="row">
          <input className="input grow" placeholder="Buscar ou adicionar item" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar item" />
          <button className="btn" onClick={newItem} aria-label="Novo item">{Icon.plus}</button>
        </div>
        <div className="chips">
          <span className="chip">{checked} de {items.length} marcados</span>
          {urgent > 0 && <span className="chip warn">{urgent} urgente{urgent > 1 ? 's' : ''}</span>}
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn ghost grow small" onClick={repeat} disabled={!prev}>Repetir mês anterior</button>
          <button className="btn ghost grow small" onClick={saveMonth}>Guardar este mês</button>
        </div>
        {msg && <div className="small muted" style={{ marginTop: 8 }}>{msg}</div>}
      </div>

      <div className="card" style={{ paddingTop: 6 }}>
        {groups.length === 0 && (
          <div className="empty"><p>Nenhum item com “{q}”.</p><button className="btn" onClick={newItem}>Adicionar “{q}”</button></div>
        )}
        {groups.map(([cat, list]) => (
          <details className="cat" key={cat} open>
            <summary><span>{cat}</span><span>{list.filter((i) => i.checked).length}/{list.length}</span></summary>
            <ul className="list">
              {list.map((i) => (
                <li key={i.id} className="item" onClick={() => setEdit(i)} style={{ cursor: 'pointer', opacity: i.checked ? 1 : 0.55 }}>
                  <Check on={i.checked} onChange={(v) => update(i.id, { checked: v })} label={`Comprar ${i.name}`} />
                  <div className="grow">
                    <div className="name">{i.name} {i.urgent && <span className="badge b-URG">URGENTE</span>}</div>
                    <div className="meta">{fmtQty(i.qty, i.unit)} · {i.brandMode === 'especifica' ? `só ${i.brand || 'marca definida'}` : 'aceito trocar marca'}</div>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>

      {edit && <ItemSheet key={edit.id || 'novo'} item={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function ItemSheet({ item, onClose }: { item: ListItem; onClose: () => void }) {
  const [d, setD] = useState<ListItem>(item);
  const [qty, setQty] = useState(numStr(item.qty));
  const close = onClose;
  const save = () => {
    const q = parseNum(qty) ?? 0;
    if (!d.name.trim() || q <= 0) return;
    const v = { ...d, name: d.name.trim(), qty: q };
    if (!v.id) setState((s) => ({ ...s, items: [...s.items, { ...v, id: uid() }] }));
    else update(v.id, v);
    close();
  };
  return (
    <Sheet open onClose={close}>
      <h2>{d.id ? 'Editar item' : 'Novo item'}</h2>
      <Field label="Nome"><input className="input" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
      <Field label="Categoria">
        <select className="input" value={d.category} onChange={(e) => setD({ ...d, category: e.target.value })}>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </Field>
      <div className="row">
        <Field label="Quantidade no mês"><input className="input" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
        <Field label="Unidade">
          <select className="input" value={d.unit} onChange={(e) => setD({ ...d, unit: e.target.value as Unit })}>
            {UNITS.map((u) => <option key={u}>{u}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Marca">
        <Seg value={d.brandMode} options={[['troca', 'Aceito trocar'], ['especifica', 'Marca específica']]} onChange={(v) => setD({ ...d, brandMode: v })} />
      </Field>
      {d.brandMode === 'especifica' && (
        <Field label="Qual marca"><input className="input" value={d.brand ?? ''} onChange={(e) => setD({ ...d, brand: e.target.value })} placeholder="ex.: Itambé" /></Field>
      )}
      <div className="row" style={{ margin: '6px 0 16px' }}>
        <div className="grow"><strong>Urgente</strong><div className="small muted">Já acabou: compra agora, perto de casa</div></div>
        <Switch on={d.urgent} onChange={(v) => setD({ ...d, urgent: v })} label="Urgente" />
      </div>
      <button className="btn block" onClick={save}>Salvar</button>
      {d.id && (
        <button className="btn danger block" style={{ marginTop: 10 }} onClick={() => { setState((s) => ({ ...s, items: s.items.filter((i) => i.id !== d.id) })); close(); }}>
          Remover da lista
        </button>
      )}
    </Sheet>
  );
}

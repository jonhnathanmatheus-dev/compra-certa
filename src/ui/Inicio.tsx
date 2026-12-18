import { useState } from 'react';
import type { PlanEval, PlanResult } from '../core/types';
import { dayLabel, fmtDate } from '../core/dates';
import { money, fmtQty } from '../core/units';
import { useStore } from '../store';
import { Badge } from './common';
import { effectiveValidTo } from '../core/pricing';

function diffText(a: PlanEval, best: PlanEval, min: number) {
  const d = a.total - best.total;
  if (a.missingIds.length > best.missingIds.length) return `faltam ${a.missingIds.length - best.missingIds.length} itens`;
  if (d >= 0.005) return `+${money(d)}`;
  if (d <= -0.005) return `${money(-d)} a menos, abaixo do mínimo de ${money(min)}`;
  return 'mesmo valor';
}

const KIND: Record<PlanEval['kind'], string> = { A: '1 ida · 1 mercado', B: '1 ida · 2 mercados', C: '2 idas', D: 'Entrega em casa' };

export function Inicio({ r, today, go }: { r: PlanResult; today: string; go: (t: string) => void }) {
  const s = useStore((x) => x);
  const [open, setOpen] = useState(false);
  const item = (id: string) => s.items.find((i) => i.id === id)!;
  const store = (id: string) => s.stores.find((x) => x.id === id);
  const price = (id: string) => s.prices.find((p) => p.id === id);
  const leg = (id: string) => s.travel[`casa>${id}`];

  const needsHome = !s.home;
  const noStores = !s.stores.some((x) => x.active);
  const noPrices = !s.prices.length;

  return (
    <>
      {r.urgent && (
        <div className="card" style={{ borderLeft: '5px solid var(--danger)' }}>
          <div className="row"><span className="badge b-URG">URGENTE</span><span className="small muted">não espera o plano do mês</span></div>
          <p style={{ margin: '8px 0 0', fontWeight: 600 }}>{r.urgent.sentence}</p>
        </div>
      )}

      {(needsHome || noStores || noPrices) && (
        <div className="card">
          <h2>Para montar o plano</h2>
          <ol className="stack" style={{ paddingLeft: 20, margin: 0 }}>
            <li style={{ opacity: needsHome ? 1 : .5 }}>{needsHome ? 'Diga onde você está' : '✓ Local definido'}</li>
            <li style={{ opacity: noStores ? 1 : .5 }}>{noStores ? 'Busque e ative os mercados por perto' : '✓ Mercados ativos'}</li>
            <li style={{ opacity: noPrices ? 1 : .5 }}>{noPrices ? 'Digite alguns preços (o que você viu na loja ou na nota)' : '✓ Preços cadastrados'}</li>
          </ol>
          <button className="btn block" style={{ marginTop: 14 }} onClick={() => go(needsHome || noStores ? 'local' : 'precos')}>
            {needsHome ? 'Definir onde estou' : noStores ? 'Buscar mercados' : 'Digitar preços'}
          </button>
        </div>
      )}

      {r.best ? (
        <div className="card hero">
          <div className="label">Melhor plano · {KIND[r.best.kind]}</div>
          <div className="sentence">{r.headline}</div>
          <div className="total">{money(r.best.total)}</div>
          <div className="sub">
            produtos {money(r.best.productsCost)}
            {r.best.fuelCost > 0 && <> · combustível {money(r.best.fuelCost)}</>}
            {r.best.timeCost > 0 && <> · tempo {money(r.best.timeCost)}</>}
            {r.best.fees > 0 && <> · taxas {money(r.best.fees)}</>}
          </div>
          <div className="cover">
            <div className="cover-bar"><i style={{ width: `${Math.round(r.coverage * 100)}%` }} /></div>
            <span>{r.best.coveredIds.length} de {r.listCount} itens com preço</span>
          </div>
          <div className="why-box">
            <p className="why">{r.why}</p>
            {r.compareNote && <p className="small">{r.compareNote}</p>}
            {r.simplerNote && <p className="small">{r.simplerNote}</p>}
          </div>
          <button className="btn light block" style={{ marginTop: 16 }} onClick={() => setOpen(!open)}>{open ? 'Esconder detalhes' : 'Ver detalhes'}</button>
        </div>
      ) : (
        !needsHome && !noStores && <div className="card"><p style={{ margin: 0 }}>{r.sentence}</p></div>
      )}

      {r.warnings.length > 0 && (
        <div className="card">
          <h2>Atenção</h2>
          {r.warnings.map((w) => <div key={w} className={`alert ${w.startsWith('Recomendação fraca') ? 'urgent' : ''}`}>{w}</div>)}
        </div>
      )}

      {open && r.best && (
        <div className="card">
          <h2>O que comprar em cada lugar</h2>
          {r.best.trips.map((t) => t.storeIds.map((sid) => {
            const st = store(sid);
            const lines = r.best!.lines.filter((l) => l.storeId === sid && l.date === t.date);
            const sum = lines.reduce((a, l) => a + l.cost, 0);
            const lg = leg(sid);
            return (
              <div className="trip" key={t.date + sid}>
                <div className="row"><strong className="grow">{dayLabel(t.date, today)} · {st?.name}</strong><span className="price">{money(sum)}</span></div>
                <div className="small muted">
                  {st?.kind === 'entrega' ? 'entrega em casa' : lg ? `${lg.km.toFixed(1).replace('.', ',')} km · ${Math.round(lg.min)} min de carro${lg.approx ? ' (aprox.)' : ''}` : ''}
                  {st?.kind === 'loja' && !st.hoursConfirmed && ' · confirme o horário antes de ir'}
                </div>
                <ul className="list">
                  {lines.map((l) => {
                    const it = item(l.itemId); const p = price(l.entryId);
                    return (
                      <li key={l.itemId} className="item">
                        <div className="grow">
                          <div className="name">{it.name}</div>
                          <div className="meta">
                            {fmtQty(it.qty, it.unit)}{p?.brand ? ` · ${p.brand}` : ''} · {p && <Badge s={p.source} />} visto {fmtDate(p?.seenAt)}
                            {p && effectiveValidTo(p) ? ` · válido até ${fmtDate(effectiveValidTo(p))}` : ''}
                            {l.notes.length > 0 && <> · {l.notes.join('; ')}</>}
                          </div>
                        </div>
                        <span className="price">{money(l.cost)}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          }))}
          {(r.best.missingIds.length > 0 || r.unpricedIds.length > 0) && (
            <>
              <h3>Sem preço neste plano ({r.best.missingIds.length + r.unpricedIds.length})</h3>
              <p className="small muted" style={{ marginTop: 0 }}>
                {[...r.best.missingIds, ...r.unpricedIds].map((id) => item(id).name).join(', ')}.
              </p>
            </>
          )}
        </div>
      )}

      {r.best && r.alternatives.length > 0 && (
        <div className="card">
          <h2>Outras opções</h2>
          <ul className="list">
            {r.alternatives.slice(0, 4).map((a, i) => (
              <li className="item" key={i}>
                <div className="grow">
                  <div className="name">{a.trips.map((t) => `${t.storeIds.map((x) => store(x)?.name).join(' + ')} · ${dayLabel(t.date, today)}`).join('  →  ')}</div>
                  <div className="meta">{KIND[a.kind]} · {diffText(a, r.best!, s.settings.minSavings)}</div>
                </div>
                <span className="price">{money(a.total)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {r.best && <p className="small muted" style={{ textAlign: 'center' }}>Calculado em {Math.max(1, Math.round(r.elapsedMs))} ms, testando todos os dias possíveis dos próximos {s.settings.horizonDays} dias.</p>}
    </>
  );
}

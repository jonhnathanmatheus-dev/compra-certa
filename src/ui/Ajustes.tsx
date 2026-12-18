import { Fragment, useState } from 'react';
import type { Period, Settings } from '../core/types';
import { WD_SHORT } from '../core/dates';
import { getState, replaceState, setState, useStore, type FamilyData } from '../store';
import { Field, Seg, Switch, numStr, parseNum } from './common';

const PERIODS: Array<[Period, string]> = [['manha', 'Manhã'], ['tarde', 'Tarde'], ['noite', 'Noite']];
const WHO = ['Bianca', 'John', 'Juntos'];

function Num({ label, value, onChange, suffix }: { label: string; value: number | null; onChange: (v: number | null) => void; suffix?: string }) {
  const [t, setT] = useState(numStr(value));
  return (
    <Field label={label + (suffix ? ` (${suffix})` : '')}>
      <input className="input" inputMode="decimal" value={t} onChange={(e) => { setT(e.target.value); onChange(parseNum(e.target.value)); }} />
    </Field>
  );
}

export function Ajustes() {
  const st = useStore((s) => s.settings);
  const theme = useStore((s) => s.theme);
  const set = (p: Partial<Settings>) => setState((s) => ({ ...s, settings: { ...s.settings, ...p } }));
  const [msg, setMsg] = useState('');

  const slotOf = (w: number, p: Period) => st.slots.find((x) => x.weekday === w && x.period === p);
  const cycle = (w: number, p: Period) => {
    const cur = slotOf(w, p);
    const next = !cur ? WHO[0] : WHO[WHO.indexOf(cur.who) + 1];
    const rest = st.slots.filter((x) => !(x.weekday === w && x.period === p));
    set({ slots: next ? [...rest, { weekday: w, period: p, who: next }] : rest });
  };

  const exportar = () => {
    const blob = new Blob([JSON.stringify(getState(), null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `compra-certa-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  const importar = (f: File) => f.text().then((t) => {
    try { const d = JSON.parse(t) as FamilyData; if (!Array.isArray(d.items)) throw 0; replaceState(d); setMsg('Dados importados.'); }
    catch { setMsg('Arquivo inválido.'); }
  });

  return (
    <>
      <div className="card">
        <h2>Carro e custos</h2>
        <div className="row">
          <Num label="Consumo" suffix="km/L" value={st.kmPerLiter} onChange={(v) => v && set({ kmPerLiter: v })} />
          <Num label="Combustível" suffix="R$/L" value={st.fuelPrice} onChange={(v) => set({ fuelPrice: v })} />
        </div>
        <Num label="Valor do nosso tempo (opcional)" suffix="R$/hora" value={st.timeValuePerHour} onChange={(v) => set({ timeValuePerHour: v })} />
        <Num label="Tempo dentro do mercado" suffix="min" value={st.minutesPerStore} onChange={(v) => v != null && set({ minutesPerStore: v })} />
      </div>

      <div className="card">
        <h2>Regras do plano</h2>
        <Field label="Máximo de idas no mês">
          <Seg value={st.maxTrips} options={[[1, '1 ida'], [2, 'Até 2 idas']]} onChange={(v) => set({ maxTrips: v })} />
        </Field>
        <div className="row">
          <Num label="Economia mínima p/ 2ª ida" suffix="R$" value={st.minSavings} onChange={(v) => v != null && set({ minSavings: v })} />
          <Num label="Dias entre as idas" suffix="máx." value={st.maxDaysBetweenTrips} onChange={(v) => v != null && set({ maxDaysBetweenTrips: Math.round(v) })} />
        </div>
        <div className="row">
          <div className="grow"><strong>Ignorar preço com cartão da loja</strong><div className="small muted">O app avisa quando existir</div></div>
          <Switch on={st.ignoreCardPrices} onChange={(v) => set({ ignoreCardPrices: v })} label="Ignorar preço com cartão" />
        </div>
      </div>

      <div className="card">
        <h2>Quando podemos ir</h2>
        <p className="small muted" style={{ marginTop: -4 }}>Toque para trocar: vazio → Bianca → John → Juntos.</p>
        <div className="grid-slots">
          <span />
          {PERIODS.map(([, l]) => <strong key={l} className="small" style={{ textAlign: 'center' }}>{l}</strong>)}
          {[1, 2, 3, 4, 5, 6, 0].map((w) => (
            <Fragment key={w}>
              <strong className="small">{WD_SHORT[w]}</strong>
              {PERIODS.map(([p]) => {
                const sl = slotOf(w, p);
                return <button key={`${w}${p}`} className={sl ? 'on' : ''} onClick={() => cycle(w, p)}>{sl?.who ?? '—'}</button>;
              })}
            </Fragment>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>Aparência</h2>
        <Seg value={theme} options={[['auto', 'Automático'], ['claro', 'Claro'], ['escuro', 'Escuro']]} onChange={(v) => setState((s) => ({ ...s, theme: v }))} />
      </div>

      <div className="card">
        <h2>Seus dados</h2>
        <p className="small muted" style={{ marginTop: -4 }}>Nesta versão os dados ficam só neste aparelho. Na próxima etapa passam a sincronizar entre os dois celulares.</p>
        <div className="row">
          <button className="btn ghost grow" onClick={exportar}>Exportar cópia</button>
          <label className="btn ghost grow">Importar<input type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importar(e.target.files[0])} /></label>
        </div>
        {msg && <div className="small muted" style={{ marginTop: 8 }}>{msg}</div>}
      </div>
    </>
  );
}

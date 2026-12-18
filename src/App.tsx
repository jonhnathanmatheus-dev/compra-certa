import { useEffect, useMemo, useState } from 'react';
import { plan } from './core/planner';
import { toISO } from './core/dates';
import { useStore } from './store';
import { Icon } from './ui/common';
import { Inicio } from './ui/Inicio';
import { Lista } from './ui/Lista';
import { Precos } from './ui/Precos';
import { Local, refreshTravel } from './ui/Local';
import { Ajustes } from './ui/Ajustes';

const TABS = [
  ['inicio', 'Início', Icon.home], ['lista', 'Lista', Icon.list], ['precos', 'Preços', Icon.tag], ['local', 'Local', Icon.pin], ['ajustes', 'Ajustes', Icon.cog],
] as const;
const TITLES: Record<string, string> = { inicio: 'Compra Certa', lista: 'Lista do mês', precos: 'Preços', local: 'Local e mercados', ajustes: 'Ajustes' };

export default function App() {
  const s = useStore((x) => x);
  const [tab, setTab] = useState<string>(() => location.hash.slice(1) || 'inicio');
  const today = toISO(new Date());

  useEffect(() => { document.documentElement.dataset.theme = s.theme; }, [s.theme]);
  useEffect(() => { history.replaceState(null, '', `#${tab}`); window.scrollTo({ top: 0 }); }, [tab]);
  useEffect(() => { refreshTravel(); }, []);

  const result = useMemo(
    () => plan({ items: s.items, stores: s.stores, prices: s.prices, settings: s.settings, home: s.home ?? { label: '', lat: 0, lon: 0 }, travel: s.travel, today }),
    [s.items, s.stores, s.prices, s.settings, s.home, s.travel, today],
  );

  return (
    <div className="app">
      <header className="top">
        <div className="brand">{tab === 'inicio' && <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" />}<h1>{TITLES[tab]}</h1></div>
        {tab === 'inicio' && (
          <button className="place-chip" onClick={() => setTab('local')}>{Icon.pin}<span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.home?.label ?? 'Definir local'}</span></button>
        )}
      </header>
      <main key={tab}>
        {tab === 'inicio' && <Inicio r={result} today={today} go={setTab} />}
        {tab === 'lista' && <Lista />}
        {tab === 'precos' && <Precos today={today} />}
        {tab === 'local' && <Local />}
        {tab === 'ajustes' && <Ajustes />}
      </main>
      <nav className="nav">
        {TABS.map(([id, label, icon]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)} aria-current={tab === id}>{icon}{label}</button>
        ))}
      </nav>
    </div>
  );
}

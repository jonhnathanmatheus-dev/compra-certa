// Estado da família. Na fase 1a fica no próprio aparelho (localStorage);
// na 1b passa a sincronizar pelo Firestore, separado por família.
import { useSyncExternalStore } from 'react';
import type { ListItem, Place, PriceEntry, Settings, Store, TravelMatrix } from './core/types';
import { seedItems } from './data/produtos';

export interface FamilyData {
  version: 1;
  familyId: string;
  items: ListItem[];
  stores: Store[];
  prices: PriceEntry[];
  settings: Settings;
  home: Place | null;
  travel: TravelMatrix;
  travelKey: string;
  storesSource: string;
  archive: Array<{ month: string; items: ListItem[] }>;
  theme: 'auto' | 'claro' | 'escuro';
}

export const defaultSettings = (): Settings => ({
  kmPerLiter: 10,
  fuelPrice: null,
  timeValuePerHour: null,
  maxTrips: 2,
  minSavings: 30,
  maxDaysBetweenTrips: 3,
  minutesPerStore: 45,
  ignoreCardPrices: true,
  radiusKm: 8,
  horizonDays: 14,
  // Bianca de dia em dias úteis; os dois juntos à noite. Tudo ajustável.
  slots: [
    ...[1, 2, 3, 4, 5].map((w) => ({ weekday: w, period: 'tarde' as const, who: 'Bianca' })),
    ...[1, 2, 3, 4, 5].map((w) => ({ weekday: w, period: 'noite' as const, who: 'Juntos' })),
    { weekday: 6, period: 'manha' as const, who: 'Juntos' },
  ],
});

const KEY = 'compracerta:v1';

function initial(): FamilyData {
  return {
    version: 1, familyId: 'local', items: seedItems(), stores: [], prices: [], settings: defaultSettings(),
    home: null, travel: {}, travelKey: '', storesSource: '', archive: [], theme: 'auto',
  };
}

function load(): FamilyData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...initial(), ...JSON.parse(raw) };
  } catch { /* começa do zero */ }
  return initial();
}

let state: FamilyData = load();
const listeners = new Set<() => void>();

export function getState() { return state; }
export function setState(fn: (s: FamilyData) => FamilyData) {
  state = fn(state);
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* sem espaço */ }
  listeners.forEach((l) => l());
}
export function replaceState(s: FamilyData) { setState(() => ({ ...initial(), ...s })); }
export function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
export function useStore<T>(sel: (s: FamilyData) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state));
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

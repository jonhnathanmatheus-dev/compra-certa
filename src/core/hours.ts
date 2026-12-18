import type { Period } from './types';

/** Faixa de cada período, em minutos do dia. */
export const PERIOD_RANGE: Record<Period, [number, number]> = {
  manha: [8 * 60, 12 * 60],
  tarde: [12 * 60, 18 * 60],
  noite: [18 * 60, 22 * 60],
};

const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

/**
 * Lê o formato simples do OpenStreetMap ("Mo-Sa 08:00-22:00; Su 08:00-18:00", "24/7").
 * Devolve, por dia da semana, as faixas abertas. null = não deu para entender.
 */
export function parseHours(h?: string): Array<Array<[number, number]>> | null {
  if (!h) return null;
  const s = h.trim();
  const week: Array<Array<[number, number]>> = [[], [], [], [], [], [], []];
  if (s === '24/7') return week.map(() => [[0, 24 * 60]]);
  const rules = s.split(';').map((r) => r.trim()).filter(Boolean);
  for (const r of rules) {
    const m = r.match(/^((?:[A-Z][a-z](?:-[A-Z][a-z])?,?)+)?\s*((?:\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2},?\s*)+)$/);
    if (!m) return null;
    const dayPart = m[1];
    let days: number[] = [0, 1, 2, 3, 4, 5, 6];
    if (dayPart) {
      days = [];
      for (const seg of dayPart.split(',').filter(Boolean)) {
        const [a, b] = seg.split('-');
        const ia = DAYS.indexOf(a);
        const ib = b ? DAYS.indexOf(b) : ia;
        if (ia < 0 || ib < 0) return null;
        // Mo-Su => 1..0 (passa pelo fim da semana)
        let i = ia;
        for (let guard = 0; guard < 7; guard++) {
          days.push(i);
          if (i === ib) break;
          i = (i + 1) % 7;
        }
      }
    }
    const ranges = m[2].split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
      const [f, t] = x.split('-').map((y) => y.trim());
      const toMin = (z: string) => { const [hh, mm] = z.split(':').map(Number); return hh * 60 + mm; };
      let end = toMin(t);
      if (end === 0) end = 24 * 60;
      return [toMin(f), end] as [number, number];
    });
    for (const d of days) week[d] = ranges; // regra posterior substitui a anterior, como no OSM
  }
  return week;
}

/** true = aberto em parte do período; false = fechado; null = horário desconhecido. */
export function openDuring(h: string | undefined, weekday: number, period: Period): boolean | null {
  const w = parseHours(h);
  if (!w) return null;
  const [ps, pe] = PERIOD_RANGE[period];
  return w[weekday].some(([a, b]) => a < pe - 30 && b > ps + 30);
}

import type {
  ISODate, Line, ListItem, Place, PlanEval, PlanResult, PriceEntry, Settings, Store, TravelLeg, TravelMatrix, Trip, UrgentPlan,
} from './types';
import { addDays, dayLabel, diffDays, weekday } from './dates';
import { openDuring } from './hours';
import { bestOffer, type Offer } from './pricing';
import { approxLeg } from './geo';
import { money } from './units';

export interface PlanInput {
  items: ListItem[];
  stores: Store[];
  prices: PriceEntry[];
  settings: Settings;
  home: Place;
  travel: TravelMatrix;
  today: ISODate;
}

const HOME = 'casa';

export function plan(input: PlanInput): PlanResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { items, prices, settings, home, travel, today } = input;
  const stores = input.stores.filter((s) => s.active);
  const storeById = new Map(stores.map((s) => [s.id, s]));
  const physical = stores.filter((s) => s.kind === 'loja');
  const delivery = stores.filter((s) => s.kind === 'entrega');

  const urgentItems = items.filter((i) => i.urgent);
  const monthly = items.filter((i) => i.checked && !i.urgent);

  // ---------- preços indexados ----------
  const byItemStore = new Map<string, PriceEntry[]>();
  for (const p of prices) {
    if (!storeById.has(p.storeId)) continue;
    const k = `${p.itemId}|${p.storeId}`;
    const arr = byItemStore.get(k);
    if (arr) arr.push(p); else byItemStore.set(k, [p]);
  }
  const offerMemo = new Map<string, Offer | null>();
  const offer = (item: ListItem, storeId: string, date: ISODate): Offer | null => {
    const k = `${item.id}|${storeId}|${date}`;
    if (offerMemo.has(k)) return offerMemo.get(k)!;
    const entries = byItemStore.get(`${item.id}|${storeId}`) ?? [];
    const r = entries.length ? bestOffer(item, entries, date, settings).offer : null;
    offerMemo.set(k, r);
    return r;
  };

  // ---------- dias possíveis ----------
  const horizon: ISODate[] = [];
  for (let i = 0; i < settings.horizonDays; i++) horizon.push(addDays(today, i));
  const slotDays = horizon.filter((d) => settings.slots.some((s) => s.weekday === weekday(d)));

  /** Loja pode receber a gente nesse dia em algum horário nosso? null = não sabemos. */
  const storeOpen = (s: Store, d: ISODate): boolean | null => {
    if (s.kind === 'entrega') return true;
    const ss = settings.slots.filter((x) => x.weekday === weekday(d));
    if (!ss.length) return false;
    let unknown = false;
    for (const sl of ss) {
      const o = openDuring(s.hours, weekday(d), sl.period);
      if (o === true) return true;
      if (o === null) unknown = true;
    }
    return unknown ? null : false;
  };

  // ---------- deslocamento ----------
  const leg = (a: string, b: string): TravelLeg => {
    const k = `${a}>${b}`;
    if (travel[k]) return travel[k];
    const pa = a === HOME ? home : storeById.get(a)!;
    const pb = b === HOME ? home : storeById.get(b)!;
    return approxLeg(pa.lat, pa.lon, pb.lat, pb.lon);
  };
  const tripTravel = (t: Trip) => {
    const ids = t.storeIds;
    if (ids.length === 1 && storeById.get(ids[0])!.kind === 'entrega') {
      const s = storeById.get(ids[0])!;
      return { km: 0, min: 0, fuel: 0, time: 0, fees: (s.deliveryFee ?? 0) + (s.serviceFee ?? 0), approx: false, order: ids };
    }
    const orders = ids.length === 2 ? [ids, [ids[1], ids[0]]] : [ids];
    let best: { km: number; min: number; approx: boolean; order: string[] } | null = null;
    for (const o of orders) {
      const path = [HOME, ...o, HOME];
      let km = 0, min = 0, approx = false;
      for (let i = 0; i < path.length - 1; i++) {
        const l = leg(path[i], path[i + 1]);
        km += l.km; min += l.min; approx = approx || l.approx;
      }
      if (!best || km < best.km) best = { km, min, approx, order: o };
    }
    const fuel = settings.fuelPrice && settings.kmPerLiter > 0 ? (best!.km / settings.kmPerLiter) * settings.fuelPrice : 0;
    const time = settings.timeValuePerHour ? ((best!.min + settings.minutesPerStore * ids.length) / 60) * settings.timeValuePerHour : 0;
    return { ...best!, fuel, time, fees: 0 };
  };

  // ---------- referência (só para comparar planos com itens faltando; nunca é mostrada como preço) ----------
  const ref = new Map<string, number>();
  for (const it of monthly) {
    const costs: number[] = [];
    for (const s of stores) for (const d of horizon) { const o = offer(it, s.id, d); if (o) costs.push(o.cost); }
    if (costs.length) {
      // Conservador: o item que faltar conta pelo MAIOR preço conhecido.
      ref.set(it.id, Math.max(...costs));
    }
  }
  const comparable = monthly.filter((i) => ref.has(i.id));
  const unpricedIds = monthly.filter((i) => !ref.has(i.id)).map((i) => i.id);

  // ---------- avaliação de um plano ----------
  const evaluate = (kind: PlanEval['kind'], trips: Trip[]): PlanEval => {
    const visits = trips.flatMap((t) => t.storeIds.map((s) => ({ storeId: s, date: t.date })));
    const lines: Line[] = [];
    const missingIds: string[] = [];
    let productsCost = 0, missingRef = 0;
    for (const it of comparable) {
      let best: { o: Offer; v: { storeId: string; date: ISODate } } | null = null;
      for (const v of visits) {
        const o = offer(it, v.storeId, v.date);
        if (o && (!best || o.cost < best.o.cost - 1e-9)) best = { o, v };
      }
      if (best) {
        productsCost += best.o.cost;
        lines.push({ itemId: it.id, storeId: best.v.storeId, date: best.v.date, cost: best.o.cost, packs: best.o.packs, entryId: best.o.entry.id, notes: best.o.notes });
      } else {
        missingIds.push(it.id);
        missingRef += ref.get(it.id)!;
      }
    }
    let fuelCost = 0, timeCost = 0, fees = 0, travelKm = 0;
    const warnings: string[] = [];
    const orderedTrips: Trip[] = [];
    for (const t of trips) {
      const tr = tripTravel(t);
      fuelCost += tr.fuel; timeCost += tr.time; fees += tr.fees; travelKm += tr.km;
      if (tr.approx) warnings.push('distância aproximada (sem rota de carro)');
      orderedTrips.push({ date: t.date, storeIds: tr.order });
    }
    const total = productsCost + fuelCost + timeCost + fees;
    // Faltou item? Vai precisar de outra parada: conta também o mínimo que vale uma parada.
    const missingPenalty = missingIds.length ? missingRef + Math.max(settings.minSavings, 1) : 0;
    return {
      kind, trips: orderedTrips, productsCost, fuelCost, timeCost, fees, travelKm, total,
      score: total + missingPenalty, lines, coveredIds: lines.map((l) => l.itemId), missingIds, warnings,
    };
  };

  // ---------- enumeração ----------
  const A: PlanEval[] = [], B: PlanEval[] = [], C: PlanEval[] = [], D: PlanEval[] = [];
  // Só entram na disputa os mercados com algum preço (os outros não têm como ganhar).
  const priced = new Set(prices.map((p) => p.storeId));
  const contenders = physical.filter((s) => priced.has(s.id));
  const openOn = new Map<string, Store[]>();
  for (const d of slotDays) openOn.set(d, contenders.filter((s) => storeOpen(s, d) !== false));

  for (const d of slotDays) for (const s of openOn.get(d)!) A.push(evaluate('A', [{ date: d, storeIds: [s.id] }]));
  for (const d of horizon) for (const s of delivery) D.push(evaluate('D', [{ date: d, storeIds: [s.id] }]));
  for (const d of slotDays) {
    const os = openOn.get(d)!;
    for (let i = 0; i < os.length; i++) for (let j = i + 1; j < os.length; j++) B.push(evaluate('B', [{ date: d, storeIds: [os[i].id, os[j].id] }]));
  }
  if (settings.maxTrips >= 2) {
    for (let a = 0; a < slotDays.length; a++) for (let b = a + 1; b < slotDays.length; b++) {
      const d1 = slotDays[a], d2 = slotDays[b];
      const gap = diffDays(d1, d2);
      if (gap > settings.maxDaysBetweenTrips) break;
      for (const s1 of openOn.get(d1)!) for (const s2 of openOn.get(d2)!) {
        C.push(evaluate('C', [{ date: d1, storeIds: [s1.id] }, { date: d2, storeIds: [s2.id] }]));
      }
    }
  }

  const byScore = (x: PlanEval, y: PlanEval) => x.score - y.score || x.trips[0].date.localeCompare(y.trips[0].date) || x.total - y.total;
  const min = (arr: PlanEval[]) => (arr.length ? [...arr].sort(byScore)[0] : null);

  const bestA = min(A), bestB = min(B), bestC = min(C), bestD = min(D);
  const singles = [bestA, bestD].filter(Boolean) as PlanEval[];
  const best1 = min(singles);

  // Hoje, tudo num mercado só (para a frase "tudo no X hoje sairia...")
  const todayA = contenders
    .filter((s) => {
      const w = weekday(today);
      return ['manha', 'tarde', 'noite'].some((p) => openDuring(s.hours, w, p as 'manha') !== false);
    })
    .map((s) => evaluate('A', [{ date: today, storeIds: [s.id] }]));
  const todaySingle = min(todayA);

  const warnings: string[] = [];
  if (!monthly.length && !urgentItems.length) warnings.push('A lista do mês está vazia.');
  if (!physical.length && !delivery.length) warnings.push('Nenhum mercado ativo. Defina onde você está e ative mercados.');
  if (!slotDays.length && physical.length) warnings.push('Nenhum dia possível nos próximos 14 dias. Confira os dias e horários em Ajustes.');
  if (settings.fuelPrice == null) warnings.push('Preço do combustível não informado: o custo das idas não entrou na conta.');

  let best: PlanEval | null = best1;
  let why = '';
  const extra: Array<[PlanEval | null, string]> = [[bestB, 'parar em dois mercados na mesma saída'], [bestC, 'dividir em duas idas']];
  if (best1) {
    const qualified: PlanEval[] = [];
    const notEnough: string[] = [];
    for (const [cand, label] of extra) {
      if (!cand) continue;
      const saving = best1.score - cand.score;
      if (saving >= settings.minSavings) qualified.push(cand);
      else if (saving > 0.5) notEnough.push(`${label} economizaria só ${money(saving)} (o mínimo é ${money(settings.minSavings)})`);
    }
    const q = min(qualified);
    if (q) {
      best = q;
      why = `${q.kind === 'B' ? 'Parar em dois mercados' : 'Dividir em duas idas'} economiza ${money(best1.score - q.score)}${settings.fuelPrice ? ` já descontando o combustível${settings.timeValuePerHour ? ' e o tempo' : ''}` : ' (sem contar combustível: informe o preço em Ajustes)'}.`;
    } else if (notEnough.length) {
      why = `Uma ida só é melhor: ${notEnough[0]}.`;
    } else {
      why = best1.kind === 'D' ? 'Pedir pelo app de entrega sai mais barato que ir até o mercado, já contando as taxas.' : 'É o mercado e o dia com o menor custo total para a sua lista.';
    }
  }

  const listCount = monthly.length;
  const coverage = best && listCount ? best.coveredIds.length / listCount : 0;
  const weak = !!best && coverage < 0.7;

  const nameOf = (id: string) => storeById.get(id)?.name ?? '?';
  const tripText = (t: Trip) => `${dayLabel(t.date, today)} no ${t.storeIds.map(nameOf).join(' e no ')}`;

  let sentence = '';
  let headline = '';
  let compareNote = '';
  if (!best) {
    sentence = !ref.size && monthly.length
      ? 'Ainda não há preços para a sua lista. Digite alguns preços para eu montar o plano.'
      : 'Ainda não dá para montar um plano.';
  } else {
    const how = best.kind === 'D' ? `pedir ${dayLabel(best.trips[0].date, today)} pelo ${nameOf(best.trips[0].storeIds[0])}`
      : best.kind === 'C' ? `${tripText(best.trips[0])} e ${tripText(best.trips[1])}`
      : tripText(best.trips[0]);
    const custo = best.kind === 'D' ? 'com as taxas' : settings.fuelPrice != null ? 'com combustível' : 'sem contar combustível';
    sentence = `O melhor plano é ${how}: cerca de ${money(best.total)} no total, ${custo}.`;
    headline = how.charAt(0).toUpperCase() + how.slice(1);
    if (todaySingle && !(best.kind === 'A' && best.trips[0].date === today && best.trips[0].storeIds[0] === todaySingle.trips[0].storeIds[0])) {
      const sameSet = todaySingle.coveredIds.length === best.coveredIds.length;
      compareNote = `Tudo no ${nameOf(todaySingle.trips[0].storeIds[0])} hoje sairia por ${money(todaySingle.total)}${sameSet ? '' : ` (${todaySingle.coveredIds.length} de ${listCount} itens com preço)`}.`;
      sentence += ` ${compareNote}`;
    }
  }

  let simplerNote = '';
  if (best && bestA && best !== bestA) {
    const diff = bestA.score - best.score;
    simplerNote = `Mais simples: tudo ${tripText(bestA.trips[0])}, por ${money(bestA.total)} (${money(diff)} a mais${bestA.missingIds.length !== best.missingIds.length ? ', comparando os mesmos itens' : ''}).`;
  } else if (best && best.kind === 'A') {
    simplerNote = 'Esta já é a opção mais simples: uma ida, um mercado.';
  }

  if (best) {
    if (weak) warnings.push(`Recomendação fraca: só ${best.coveredIds.length} de ${listCount} itens têm preço nesse plano.`);
    for (const t of best.trips) for (const id of t.storeIds) {
      const s = storeById.get(id)!;
      if (s.kind === 'loja' && (!s.hoursConfirmed || storeOpen(s, t.date) === null)) warnings.push(`${s.name}: horário não confirmado, confirme antes de ir.`);
    }
    if (best.lines.some((l) => prices.find((p) => p.id === l.entryId)?.source === 'ONLINE')) warnings.push('Alguns preços são da loja online e podem ser diferentes na loja física.');
    if (best.lines.some((l) => l.notes.includes('preço antigo'))) warnings.push('Alguns preços têm mais de 45 dias. Vale conferir.');
    if (best.lines.some((l) => l.notes.some((n) => n.startsWith('há preço menor só com cartão')))) warnings.push('Há preços menores que exigem cartão ou app da loja (não usados na conta).');
    warnings.push(...new Set(best.warnings));
  }

  // alternativas: as melhores de cada tipo + próximas
  const all = [...A, ...B, ...C, ...D].sort(byScore);
  const alternatives: PlanEval[] = [];
  const seen = new Set<string>();
  for (const p of all) {
    // uma alternativa por combinação de mercados (sem repetir a mesma loja em outro dia)
    const key = p.kind + ':' + p.trips.flatMap((t) => t.storeIds).sort().join('+');
    const bestKey = best ? best.kind + ':' + best.trips.flatMap((t) => t.storeIds).sort().join('+') : '';
    if (seen.has(key) || p === best || key === bestKey) continue;
    // mais trabalhosa e sem vantagem nenhuma: não vale mostrar
    if (p.kind === 'C' && p.trips[0].storeIds[0] === p.trips[1].storeIds[0]) continue;
    if (best && (p.kind === 'B' || p.kind === 'C') && p.total >= best.total - 0.005 && p.missingIds.length >= best.missingIds.length) continue;
    seen.add(key);
    alternatives.push(p);
    if (alternatives.length >= 5) break;
  }

  const urgent = urgentPlan(urgentItems, physical, today, offer, tripTravel, nameOf, (id) => leg(HOME, id).km);

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    ok: !!best, best, simplest: bestA, todaySingle, alternatives, urgent, listCount, coverage, weak, unpricedIds,
    sentence, headline, compareNote, why, simplerNote, warnings: [...new Set(warnings)], elapsedMs: t1 - t0,
  };
}

function urgentPlan(
  items: ListItem[], stores: Store[], today: ISODate,
  offer: (i: ListItem, s: string, d: ISODate) => Offer | null,
  tripTravel: (t: Trip) => { fuel: number; time: number; km: number },
  nameOf: (id: string) => string,
  oneWayKm: (id: string) => number,
): UrgentPlan | null {
  if (!items.length) return null;
  const open = stores.filter((s) => {
    const w = weekday(today);
    return ['manha', 'tarde', 'noite'].some((p) => openDuring(s.hours, w, p as 'manha') !== false);
  });
  if (!open.length) {
    return { storeId: null, itemIds: items.map((i) => i.id), productsCost: 0, travelCost: 0, coveredIds: [], missingIds: items.map((i) => i.id), sentence: `Urgente: ${items.map((i) => i.name.toLowerCase()).join(', ')}. Ative um mercado perto de casa para eu sugerir onde comprar.` };
  }
  let best: { s: Store; products: number; travel: number; covered: string[]; score: number; km: number } | null = null;
  for (const s of open) {
    let products = 0; const covered: string[] = [];
    for (const it of items) { const o = offer(it, s.id, today); if (o) { products += o.cost; covered.push(it.id); } }
    const tr = tripTravel({ date: today, storeIds: [s.id] });
    const travel = tr.fuel + tr.time;
    // mais itens com preço vence; depois menor custo; sem preço nenhum, o mais perto
    const score = (items.length - covered.length) * 1e6 + products + travel + tr.km * 1e-3;
    if (!best || score < best.score) best = { s, products, travel, covered, score, km: oneWayKm(s.id) };
  }
  const b = best!;
  const names = items.map((i) => i.name.toLowerCase()).join(', ');
  const priced = b.covered.length;
  const sentence = priced
    ? `Urgente: compre ${names} hoje no ${b.s.name} (${b.km.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km): cerca de ${money(b.products + b.travel)}${priced < items.length ? `, ${items.length - priced} sem preço` : ''}.`
    : `Urgente: compre ${names} hoje no ${nameOf(b.s.id)}, o mais perto (${b.km.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km). Sem preço.`;
  return {
    storeId: b.s.id, itemIds: items.map((i) => i.id), productsCost: b.products, travelCost: b.travel,
    coveredIds: b.covered, missingIds: items.filter((i) => !b.covered.includes(i.id)).map((i) => i.id), sentence,
  };
}

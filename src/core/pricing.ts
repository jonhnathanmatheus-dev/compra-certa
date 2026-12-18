import type { ISODate, ListItem, PriceEntry, Settings } from './types';
import { diffDays } from './dates';
import { sameDimension, toBase } from './units';

/** Validade efetiva de um preço. */
export function effectiveValidTo(e: PriceEntry): ISODate | undefined {
  if (e.validTo) return e.validTo;
  if (e.source === 'IFOOD') return e.seenAt; // app de entrega: só vale no dia em que foi visto
  return undefined;
}

export function isValidOn(e: PriceEntry, date: ISODate): boolean {
  if (e.validFrom && date < e.validFrom) return false;
  const to = effectiveValidTo(e);
  if (to && date > to) return false;
  if (e.source === 'ENCARTE' && !e.validTo) {
    // encarte sem validade conhecida: só vale no dia em que foi visto
    return date === e.seenAt;
  }
  return true;
}

export const STALE_DAYS = 45;

export interface Offer {
  cost: number;
  packs: number;
  entry: PriceEntry;
  notes: string[];
}

function brandOk(item: ListItem, e: PriceEntry): boolean {
  if (item.brandMode !== 'especifica' || !item.brand) return true;
  return (e.brand ?? '').trim().toLowerCase() === item.brand.trim().toLowerCase();
}

/** Custo de comprar o item inteiro usando uma entrada; null se não der. */
function costWith(item: ListItem, e: PriceEntry, others: PriceEntry[]): { cost: number; packs: number; notes: string[] } | null {
  if (!sameDimension(item.unit, e.packUnit)) return null;
  const need = toBase(item.qty, item.unit);
  const pack = toBase(e.packSize, e.packUnit);
  if (!(need > 0) || !(pack > 0) || !(e.price >= 0)) return null;
  const notes: string[] = [];

  if (e.soldByWeight) {
    return { cost: (need / pack) * e.price, packs: need / pack, notes };
  }

  const packs = Math.ceil(need / pack - 1e-9);
  let unitPrice = e.price;
  if (e.wholesale && packs >= e.wholesale.minQty) {
    unitPrice = e.wholesale.price;
    notes.push(`preço de atacado (a partir de ${e.wholesale.minQty})`);
  }

  if (e.limitPerCustomer && packs > e.limitPerCustomer) {
    // O que passar do limite precisa de outro preço (sem limite) na mesma loja.
    const rest = packs - e.limitPerCustomer;
    const restNeedBase = rest * pack;
    let best: number | null = null;
    for (const o of others) {
      if (o.id === e.id || o.limitPerCustomer) continue;
      if (!sameDimension(item.unit, o.packUnit)) continue;
      const op = toBase(o.packSize, o.packUnit);
      const c = o.soldByWeight ? (restNeedBase / op) * o.price : Math.ceil(restNeedBase / op - 1e-9) * o.price;
      if (best === null || c < best) best = c;
    }
    if (best === null) return null;
    notes.push(`limite de ${e.limitPerCustomer} por cliente; o resto pelo preço normal`);
    return { cost: e.limitPerCustomer * unitPrice + best, packs, notes };
  }

  return { cost: packs * unitPrice, packs, notes };
}

/**
 * Melhor forma de comprar um item numa loja num dia, respeitando
 * validade NO DIA, marca, atacado, limite e preço com cartão.
 */
export function bestOffer(
  item: ListItem,
  entries: PriceEntry[],
  date: ISODate,
  settings: Pick<Settings, 'ignoreCardPrices'>,
): { offer: Offer | null; cardCheaper: boolean } {
  const valid = entries.filter((e) => isValidOn(e, date) && brandOk(item, e));
  // Mais recente primeiro: se houver dois preços do mesmo tipo, o novo manda.
  valid.sort((a, b) => (a.seenAt < b.seenAt ? 1 : -1));
  const usable = valid.filter((e) => !(e.requiresCard && settings.ignoreCardPrices));
  let best: Offer | null = null;
  for (const e of usable) {
    const r = costWith(item, e, usable);
    if (!r) continue;
    const notes = [...r.notes];
    if (diffDays(e.seenAt, date) > STALE_DAYS && e.source !== 'ENCARTE') notes.push('preço antigo');
    if (!best || r.cost < best.cost - 1e-9) best = { cost: r.cost, packs: r.packs, entry: e, notes };
  }
  let cardCheaper = false;
  if (settings.ignoreCardPrices) {
    for (const e of valid.filter((x) => x.requiresCard)) {
      const r = costWith(item, e, usable);
      if (r && (!best || r.cost < best.cost - 1e-9)) cardCheaper = true;
    }
  }
  if (best && cardCheaper) best.notes.push('há preço menor só com cartão/app da loja');
  return { offer: best, cardCheaper };
}

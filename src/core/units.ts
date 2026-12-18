import type { BaseUnit, Unit } from './types';

export function baseOf(u: Unit): BaseUnit {
  if (u === 'kg' || u === 'g') return 'kg';
  if (u === 'L' || u === 'ml') return 'L';
  return 'un';
}

export function toBase(qty: number, u: Unit): number {
  if (u === 'g' || u === 'ml') return qty / 1000;
  return qty;
}

export function sameDimension(a: Unit, b: Unit): boolean {
  return baseOf(a) === baseOf(b);
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const money = (v: number) => brl.format(v);
export const round2 = (v: number) => Math.round(v * 100) / 100;

export function fmtQty(qty: number, u: Unit): string {
  const n = Number.isInteger(qty) ? String(qty) : qty.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  return `${n} ${u}`;
}

/** Preço por kg / L / un, para mostrar "R$ x/kg". */
export function unitPrice(price: number, packSize: number, packUnit: Unit): number {
  const b = toBase(packSize, packUnit);
  return b > 0 ? price / b : price;
}

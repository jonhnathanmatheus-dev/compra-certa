// Preços automáticos: o coletor diário (GitHub Actions) publica dados/precos.json junto com o app.
// Aqui o app baixa esse arquivo e transforma em preços para os mercados que vocês têm ativos.
// Esses preços NÃO vão para o Firestore: chegam de novo todo dia em cada aparelho.
import { useSyncExternalStore } from 'react';
import type { ListItem, PriceEntry, Store, Unit } from './core/types';
import { addDays } from './core/dates';

interface Oferta {
  nome: string; marca?: string; price: number; listPrice?: number; link?: string;
  packSize: number; packUnit: Unit; soldByWeight?: boolean;
  validFrom?: string; validTo?: string; sourceRef?: string;
  wholesale?: { minQty: number; price: number }; limitPerCustomer?: number; requiresCard?: boolean;
}
export interface RedeAuto {
  tipo: 'ONLINE' | 'ENCARTE'; ok: boolean; dia?: string; erro?: string; tentativa?: string; loja?: string;
  itens: Record<string, Oferta[]>;
}
export interface AutoData {
  versao: number; geradoEm: string; dia: string; cep?: string; regiao?: string;
  catalogo?: Record<string, string>;
  redes: Record<string, RedeAuto>;
}

const KEY = 'compracerta:auto';
const ONLINE_VALE_DIAS = 7; // preço de site sem atualização há mais de 7 dias deixa de valer

let data: AutoData | null = (() => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } })();
let status: 'ok' | 'baixando' | 'erro' | 'nunca' = data ? 'ok' : 'nunca';
let ultimaBusca = 0;
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());

export function getAuto() { return data; }
export function useAuto() {
  return useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => data);
}
export function useAutoStatus() {
  return useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => status);
}

/** Baixa o arquivo do dia (no máximo a cada 30 min, salvo se forçado). */
export async function atualizarAuto(forcar = false) {
  if (!forcar && Date.now() - ultimaBusca < 30 * 60e3) return;
  ultimaBusca = Date.now();
  status = 'baixando'; emit();
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}dados/precos.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const d = (await r.json()) as AutoData;
    if (d && d.redes && (!data || d.geradoEm >= data.geradoEm)) {
      data = d;
      try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* sem espaço: fica só na memória */ }
    }
    status = 'ok';
  } catch {
    status = data ? 'ok' : 'erro'; // sem internet: continua com o último arquivo baixado
  }
  emit();
}

export function iniciarAuto() {
  atualizarAuto(true);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') atualizarAuto(); });
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Qual item do catálogo do coletor corresponde a este item da lista. */
function chaveDoItem(item: ListItem, d: AutoData): string | null {
  const cat = d.catalogo ?? {};
  const n = norm(item.name);
  for (const [id, nome] of Object.entries(cat)) if (norm(nome) === n) return id;
  if (cat[item.id] !== undefined || (!d.catalogo && /^p\d\d$/.test(item.id))) return item.id; // item da lista inicial, mesmo renomeado
  return null;
}

/**
 * Gera os preços automáticos para os itens e mercados da família.
 * Se vocês digitaram um preço para o mesmo item no mesmo mercado depois da coleta, o de vocês vale.
 */
export function precosAuto(d: AutoData | null, items: ListItem[], stores: Store[], manual: PriceEntry[]): PriceEntry[] {
  if (!d) return [];
  const out: PriceEntry[] = [];
  const chaves = new Map(items.map((i) => [i.id, chaveDoItem(i, d)]));
  for (const st of stores) {
    if (st.kind !== 'loja' || !st.chain) continue;
    const rede = d.redes[st.chain];
    if (!rede?.dia) continue;
    for (const it of items) {
      const k = chaves.get(it.id);
      const ofs = k ? rede.itens[k] : undefined;
      if (!ofs?.length) continue;
      const meu = manual.some((p) => p.itemId === it.id && p.storeId === st.id && p.seenAt >= rede.dia!);
      if (meu) continue;
      ofs.forEach((o, n) => {
        out.push({
          id: `auto:${st.chain}:${k}:${n}:${st.id}`,
          itemId: it.id, storeId: st.id, brand: o.marca, packSize: o.packSize, packUnit: o.packUnit,
          soldByWeight: o.soldByWeight, price: o.price, source: rede.tipo, seenAt: rede.dia!,
          validFrom: o.validFrom,
          validTo: o.validTo ?? (rede.tipo === 'ONLINE' ? addDays(rede.dia!, ONLINE_VALE_DIAS) : undefined),
          wholesale: o.wholesale, limitPerCustomer: o.limitPerCustomer, requiresCard: o.requiresCard,
          sourceRef: o.sourceRef ?? (rede.tipo === 'ONLINE' ? `Site ${st.chain}` : undefined),
          label: o.nome, link: o.link, auto: true,
        });
      });
    }
  }
  return out;
}

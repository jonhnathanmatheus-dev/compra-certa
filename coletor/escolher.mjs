// Decide quais produtos encontrados servem para cada item da lista, e em que medida.
import { norm, tamanho, contagem, porQuilo } from './medidas.mjs';

const dentro = (v, f) => !f || (v >= f[0] - 1e-9 && v <= f[1] + 1e-9);

/**
 * Converte um produto encontrado (site ou encarte) numa oferta comparável para o item do catálogo.
 * p: { nome, marca?, preco, de?, porPeso?: boolean, link? }  → oferta ou null
 */
export function converter(c, p) {
  const n = norm(p.nome);
  if (!c.inc.every((re) => re.test(n)) || c.exc.test(n)) return null;
  if (!(p.preco > 0)) return null;
  const base = limpa({ nome: p.nome, marca: p.marca || undefined, price: round2(p.preco), listPrice: p.de && p.de > p.preco ? round2(p.de) : undefined, link: p.link, ...(p.extra ?? {}) });

  if (c.un === 'kg' || c.un === 'L') {
    const t = tamanho(p.nome);
    const vendidoPorPeso = p.porPeso || (porQuilo(p.nome) && !(t.base && t.dim === c.un && t.base !== 1));
    if (vendidoPorPeso) {
      if (c.un !== 'kg') return null;
      return { ...base, packSize: 1, packUnit: 'kg', soldByWeight: true };
    }
    if (!t.base || t.dim !== c.un || !dentro(t.base, c.faixa)) return null;
    return { ...base, packSize: round3(t.base * t.mult), packUnit: c.un };
  }

  // itens contados em unidades
  if (p.porPeso) return null;
  const qtd = c.conta === 'count' ? contagem(p.nome) : 1;
  if (c.minConta && qtd < c.minConta) return null;
  if (c.faixa) {
    const t = tamanho(p.nome);
    if (!t.base || !dentro(t.base, c.faixa)) return null;
  }
  return { ...base, packSize: qtd, packUnit: 'un' };
}

/** Escolhe até `max` ofertas mais baratas por kg/L/un, sem repetir produto e sem valores absurdos. */
export function escolher(c, produtos, max = 4) {
  const vistos = new Set();
  const ofs = [];
  for (const p of produtos) {
    const o = converter(c, p);
    if (!o) continue;
    const k = norm(o.nome);
    if (vistos.has(k)) continue;
    vistos.add(k);
    ofs.push({ ...o, porBase: o.price / o.packSize });
  }
  if (!ofs.length) return [];
  const ord = [...ofs].sort((a, b) => a.porBase - b.porBase);
  const med = ord[Math.floor(ord.length / 2)].porBase;
  // muito abaixo da mediana costuma ser tamanho lido errado: fica de fora
  return ord.filter((o) => ofs.length < 3 || o.porBase >= med * 0.4).slice(0, max).map(({ porBase, ...o }) => o);
}

export const round2 = (v) => Math.round(v * 100) / 100;
const round3 = (v) => Math.round(v * 1000) / 1000;

/** tira campos vazios para o arquivo ficar pequeno */
function limpa(o) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
}

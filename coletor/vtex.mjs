// Preços das lojas online (VTEX) — Atacadão e Prezunic. Só a busca pública de produtos,
// a mesma que o site usa; nada de login, carrinho ou área bloqueada no robots.txt.
import { CATALOGO } from './catalogo.mjs';
import { escolher } from './escolher.mjs';

export const UA = 'Mozilla/5.0 (compatible; CompraCerta/1.0; uso familiar, 1x por dia)';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, tentativas = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i >= tentativas) throw e;
      await sleep(5000 * i);
    }
  }
}

export async function coletarVtex({ rede, base }, cep, { pausa = 4000, log = console.log } = {}) {
  const reg = await getJson(`${base}/api/checkout/pub/regions?postalCode=${cep}&country=BRA`);
  const regionId = reg?.[0]?.id;
  if (!regionId) throw new Error('região não encontrada para o CEP');
  const itens = {};
  let falhas = 0;
  for (const c of CATALOGO) {
    await sleep(pausa);
    try {
      const produtos = [];
      const buscas = Array.isArray(c.q) ? c.q : [c.q];
      for (const [i, q] of buscas.entries()) {
       if (i) await sleep(pausa);
       const u = `${base}/api/io/_v/api/intelligent-search/product_search/?` + new URLSearchParams({
        query: q, count: '24', regionId, locale: 'pt-BR', hideUnavailableItems: 'true',
       });
       const d = await getJson(u);
       for (const p of d.products ?? []) {
        const it = p.items?.[0];
        const s = it?.sellers?.find((x) => x.sellerDefault) ?? it?.sellers?.[0];
        const co = s?.commertialOffer;
        if (!co || !(co.AvailableQuantity > 0)) continue;
        produtos.push({
          nome: p.productName, marca: limpaMarca(p.brand), preco: co.Price, de: co.ListPrice,
          porPeso: it.measurementUnit === 'kg', link: `${base}/${p.linkText}/p`,
        });
       }
      }
      const ofs = escolher(c, produtos);
      if (ofs.length) itens[c.id] = ofs;
      log(`${rede} ${c.nome}: ${ofs.length ? ofs.map((o) => `${o.price} (${o.packSize}${o.packUnit})`).join(', ') : 'nada'}`);
    } catch (e) {
      falhas++;
      log(`${rede} ${c.nome}: erro ${e.message}`);
      if (falhas >= 8) throw new Error('muitas falhas seguidas no site');
    }
  }
  return { regionId, itens };
}

function limpaMarca(b) {
  if (!b || /sem marca|atacad[aã]o s\/a|feito por nos/i.test(b)) return undefined;
  return b.trim();
}

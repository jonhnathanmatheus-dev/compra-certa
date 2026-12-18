// Lê tamanho, quantidade e "por quilo" a partir do nome do produto. Só regras simples e testadas.

/** minúsculas, sem acento, espaços simples */
export function norm(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9.,/%x\- ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const num = (s) => parseFloat(String(s).replace(',', '.'));

const UN = { kg: ['kg', 1], quilo: ['kg', 1], quilos: ['kg', 1], g: ['kg', 0.001], gr: ['kg', 0.001], grs: ['kg', 0.001], gramas: ['kg', 0.001],
  l: ['L', 1], lt: ['L', 1], lts: ['L', 1], litro: ['L', 1], litros: ['L', 1], ml: ['L', 0.001] };

/**
 * Tamanho de UMA unidade, em kg ou L (ex.: "Arroz 5kg" → {base: 5, dim: 'kg'}).
 * Se houver "6x1L" ou "caixa com 12", devolve também o multiplicador.
 */
export function tamanho(nome) {
  const n = norm(nome);
  const re = /(\d+(?:[.,]\d+)?)\s*(kg|quilos?|gramas|grs|gr|g|litros?|lts|lt|l|ml)\b/g;
  let m, ult = null;
  while ((m = re.exec(n))) ult = m;
  let base = null, dim = null;
  if (ult) { const [u, f] = UN[ult[2]]; base = num(ult[1]) * f; dim = u; }
  let mult = 1;
  const x = n.match(/\b(\d{1,2})\s*x\s*\d+(?:[.,]\d+)?\s*(kg|g|gr|l|ml|lt)\b/);
  const cx = n.match(/\b(caixa|fardo|pack|kit|embalagem|pacote)\s*(com|c\/)\s*(\d{1,2})\b/);
  if (x) mult = parseInt(x[1], 10);
  else if (cx) mult = parseInt(cx[3], 10);
  return { base, dim, mult };
}

/** Quantidade de unidades no pacote (rolos, ovos, sabonetes...). 1 se não disser. */
export function contagem(nome) {
  const n = norm(nome);
  if (/\bduzia\b/.test(n)) return 12;
  const leve = n.match(/\b(?:leve|lv)\s*(\d{1,3})\b/);
  if (leve) return parseInt(leve[1], 10);
  const c = n.match(/\b(?:c\/|com|contem|cx|caixa com|pacote com)\s*(\d{1,3})\b/);
  if (c) return parseInt(c[1], 10);
  const u = n.match(/\b(\d{1,3})\s*(?:rolos?|unidades|unids?|unds?|un|uniddades|ovos|pecas|saches)\b/);
  if (u) return parseInt(u[1], 10);
  const x = n.match(/\b(\d{1,2})\s*x\s*\d/);
  if (x) return parseInt(x[1], 10);
  return 1;
}

/** "Batata Lavada Quilo", "preço por quilo" etc. */
export function porQuilo(nome) {
  const n = norm(nome);
  return /\bpreco por quilo\b|\bpor kg\b|\bquilo\b/.test(n) || (/\bkg\b/.test(n) && !/\d\s*kg\b/.test(n));
}

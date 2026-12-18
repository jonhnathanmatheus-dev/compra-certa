// Coletor diário do Compra Certa. Roda no GitHub Actions uma vez por dia (gratuito)
// e grava public/dados/precos.json, que o app lê ao abrir.
//   node coletor/index.mjs            → todas as redes
//   node coletor/index.mjs atacadao   → só uma (para testar)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { coletarVtex } from './vtex.mjs';
import { paginasAssai, paginasGuanabara, lerEncarte } from './encartes.mjs';
import { CATALOGO } from './catalogo.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const SAIDA = join(RAIZ, 'public/dados/precos.json');
const CACHE = join(RAIZ, 'coletor/cache/encartes.json');
const CONFIG = JSON.parse(readFileSync(join(RAIZ, 'coletor/config.json'), 'utf8'));

const lerJson = (f, padrao) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return padrao; } };
const salvar = (f, d) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(d) + '\n'); };

const agora = new Date();
const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora); // AAAA-MM-DD
const so = process.argv[2]?.toLowerCase();
const key = process.env.GEMINI_API_KEY || '';

const antes = lerJson(SAIDA, { redes: {} });
const cache = lerJson(CACHE, {});
// páginas lidas há mais de 30 dias saem do cache
for (const [u, c] of Object.entries(cache)) if (c.lidoEm < new Date(agora - 30 * 864e5).toISOString().slice(0, 10)) delete cache[u];

const saida = { versao: 1, geradoEm: agora.toISOString(), dia: hoje, cep: CONFIG.cep, regiao: CONFIG.regiao,
  catalogo: Object.fromEntries(CATALOGO.map((c) => [c.id, c.nome])), redes: { ...antes.redes } };
const log = (m) => console.log(m);

async function rede(id, nome, tipo, fn) {
  if (so && so !== id) return;
  const t0 = Date.now();
  try {
    const r = await fn();
    const n = Object.keys(r.itens).length;
    if (!n && tipo === 'ONLINE') throw new Error('nenhum preço encontrado');
    saida.redes[nome] = { tipo, ok: true, dia: hoje, ...r };
    log(`✔ ${nome}: ${n} itens com preço (${Math.round((Date.now() - t0) / 1000)} s)`);
  } catch (e) {
    const velho = antes.redes?.[nome];
    // mantém os preços do último dia que deu certo, avisando do erro
    saida.redes[nome] = { ...(velho ?? { tipo, itens: {} }), ok: false, erro: String(e.message ?? e), tentativa: hoje };
    log(`✘ ${nome}: ${e.message ?? e}`);
  }
}

for (const v of CONFIG.online) {
  await rede(v.id, v.nome, 'ONLINE', () => coletarVtex({ rede: v.nome, base: v.base }, CONFIG.cep, { log }));
}

await rede('assai', 'Assaí', 'ENCARTE', async () => {
  if (!key) throw new Error('falta a chave do Gemini (GEMINI_API_KEY) para ler o encarte');
  const { loja, pags } = await paginasAssai(CONFIG.assaiLoja);
  if (!pags.length) throw new Error(`sem encarte publicado para ${loja}`);
  const r = await lerEncarte('Assaí', pags, { key, cache, hoje, log });
  if (r.falhas && !r.produtos) throw new Error(`não consegui ler as ${r.falhas} páginas do encarte`);
  return { loja, ...r };
});

await rede('guanabara', 'Guanabara', 'ENCARTE', async () => {
  if (!key) throw new Error('falta a chave do Gemini (GEMINI_API_KEY) para ler o encarte');
  const { pags } = await paginasGuanabara();
  if (!pags.length) throw new Error('encarte não encontrado no site');
  const r = await lerEncarte('Guanabara', pags, { key, cache, hoje, log });
  if (r.falhas && !r.produtos) throw new Error(`não consegui ler as ${r.falhas} páginas do encarte`);
  return r;
});

salvar(SAIDA, saida);
salvar(CACHE, cache);
const total = Object.values(saida.redes).reduce((a, r) => a + Object.keys(r.itens ?? {}).length, 0);
log(`Gravado ${SAIDA.replace(RAIZ + '/', '')}: ${total} preços de itens em ${Object.keys(saida.redes).length} redes.`);
if (!existsSync(SAIDA)) process.exit(1);

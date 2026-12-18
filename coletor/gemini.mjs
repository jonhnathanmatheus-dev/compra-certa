// Lê a foto de uma página de encarte com o Gemini (plano gratuito do Google AI Studio).
// A IA só TRANSCREVE o que está impresso; quem decide qual item é qual e faz as contas é o código.
import { UA, sleep } from './vtex.mjs';

const API = 'https://generativelanguage.googleapis.com/v1beta';

const SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      nome: { type: 'STRING', description: 'Nome do produto como impresso, com marca e tamanho (ex.: "Arroz Tio João Tipo 1 5kg")' },
      preco: { type: 'NUMBER', description: 'Preço normal de 1 unidade/embalagem, em reais' },
      por_kg: { type: 'BOOLEAN', description: 'true se o preço é por quilo (kg)' },
      preco_atacado: { type: 'NUMBER', nullable: true, description: 'Preço menor ao levar várias unidades, se houver' },
      qtd_atacado: { type: 'INTEGER', nullable: true, description: 'A partir de quantas unidades vale o preço de atacado' },
      limite: { type: 'INTEGER', nullable: true, description: 'Limite de unidades por cliente, se impresso' },
      so_cartao: { type: 'BOOLEAN', description: 'true se o preço só vale com cartão ou app da loja' },
    },
    required: ['nome', 'preco', 'por_kg', 'so_cartao'],
  },
};

const PROMPT = `Esta imagem é uma página de encarte de ofertas de supermercado no Brasil.
Liste TODOS os produtos com preço visível nesta página. Copie exatamente o que está impresso.
Regras: não invente nada; se não conseguir ler o preço com certeza, não inclua o produto.
Use ponto como separador decimal (ex.: 4.99). Se houver "a partir de N unidades" com outro preço,
preencha preco_atacado e qtd_atacado. Se o preço for "o kg"/"kg", marque por_kg.
Se a página não tiver produtos com preço, devolva [].`;

let modelos = null;

/** Descobre os modelos disponíveis para a chave: Flash primeiro, Flash-Lite de reserva. */
export async function escolherModelos(key) {
  if (modelos) return modelos;
  const r = await fetch(`${API}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } });
  if (!r.ok) throw new Error(`Gemini: chave não aceita (HTTP ${r.status})`);
  const d = await r.json();
  const nomes = (d.models ?? []).filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent')).map((m) => m.name.replace('models/', ''));
  const ver = (n) => parseFloat(n.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? '0');
  const flash = nomes.filter((n) => /^gemini-\d+(\.\d+)?-flash$/.test(n)).sort((a, b) => ver(b) - ver(a));
  const lite = nomes.filter((n) => /^gemini-\d+(\.\d+)?-flash-lite$/.test(n)).sort((a, b) => ver(b) - ver(a));
  const alias = ['gemini-flash-latest', 'gemini-flash-lite-latest'].filter((n) => nomes.includes(n));
  modelos = [...flash, ...lite, ...alias];
  if (!modelos.length) throw new Error('Gemini: nenhum modelo Flash disponível para esta chave');
  return modelos;
}

/** Baixa a imagem e devolve a lista de produtos impressos nela. */
export async function lerPagina(key, url, { log = console.log } = {}) {
  const img = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) });
  if (!img.ok) throw new Error(`imagem HTTP ${img.status}`);
  const mime = (img.headers.get('content-type') || '').split(';')[0] || (url.match(/\.png/i) ? 'image/png' : 'image/jpeg');
  const data = Buffer.from(await img.arrayBuffer()).toString('base64');
  const body = {
    contents: [{ parts: [{ inline_data: { mime_type: mime, data } }, { text: PROMPT }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: SCHEMA },
  };
  const lista = await escolherModelos(key);
  let ultimoErro;
  for (const modelo of lista) {
    for (let t = 1; t <= 2; t++) {
      const r = await fetch(`${API}/models/${modelo}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body),
        signal: AbortSignal.timeout(180000),
      });
      if (r.ok) {
        const d = await r.json();
        const txt = d.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
        const arr = JSON.parse(txt || '[]');
        if (!Array.isArray(arr)) throw new Error('resposta não é lista');
        return { modelo, produtos: arr.filter((p) => p && typeof p.nome === 'string' && typeof p.preco === 'number' && p.preco > 0) };
      }
      ultimoErro = `${modelo} HTTP ${r.status}`;
      if (r.status === 429) { // cota do minuto ou do dia: espera um pouco; se persistir, tenta o próximo modelo
        log(`  ${ultimoErro} (limite gratuito), aguardando…`);
        await sleep(65000);
        continue;
      }
      if (r.status >= 500) { await sleep(15000); continue; }
      break; // 400/403/404: tenta o próximo modelo
    }
  }
  throw new Error(`Gemini não leu a página (${ultimoErro})`);
}

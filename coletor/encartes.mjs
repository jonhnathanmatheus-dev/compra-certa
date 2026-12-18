// Encartes do Assaí (JSON público de ofertas por loja) e do Guanabara (página /encarte).
// robots.txt dos dois pede 10 s entre acessos: respeitamos.
import { UA, sleep } from './vtex.mjs';
import { lerPagina } from './gemini.mjs';
import { CATALOGO } from './catalogo.mjs';
import { escolher } from './escolher.mjs';

const CRAWL = 10000;
const br2iso = (s) => { const m = String(s).match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : undefined; };

async function texto(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} em ${url}`);
  return r.text();
}

/** Lista de páginas (imagens) do encarte do Assaí para uma loja. */
export async function paginasAssai(lojaId) {
  const d = JSON.parse(await texto('https://www.assai.com.br/sites/default/files/static/ofertas_assai.json'));
  const loja = d.lojas.find((l) => l.loja_id === lojaId);
  const pags = [];
  for (const o of d.ofertas) {
    if (!o.lojas?.some((l) => l.loja_id === lojaId)) continue;
    const de = br2iso(o.start_date), ate = br2iso(o.end_date);
    for (const im of o.images ?? []) {
      const url = im.url.startsWith('http') ? im.url : `https://www.assai.com.br${im.url}`;
      pags.push({ url, de, ate, ref: `Encarte Assaí ${o.start_date}–${o.end_date}${o.title ? ' · ' + o.title.slice(0, 60) : ''}` });
    }
  }
  return { loja: loja?.name ?? `loja ${lojaId}`, pags };
}

/** Páginas do encarte do Guanabara e a validade impressa no site. */
export async function paginasGuanabara() {
  const html = await texto('https://www.supermercadosguanabara.com.br/encarte');
  const urls = [...new Set(html.match(/https:\/\/www\.supermercadosguanabara\.com\.br\/sites\/default\/files\/styles\/encarte\/[^"'\s]+?\.(?:jpe?g|png)(?:\?itok=[\w-]+)?/gi) ?? [])];
  const v = html.replace(/<[^>]+>/g, ' ').match(/v[aá]lida de (\d{2}\/\d{2}\/\d{4}) at[eé] (\d{2}\/\d{2}\/\d{4})/i);
  const de = v ? br2iso(v[1]) : undefined, ate = v ? br2iso(v[2]) : undefined;
  return { pags: urls.map((url) => ({ url, de, ate, ref: `Encarte Guanabara ${v ? v[1] + '–' + v[2] : ''}`.trim() })) };
}

/**
 * Lê as páginas (com cache por URL: cada página nova é lida uma vez só) e monta as ofertas por item.
 * Sem validade conhecida, o encarte fica marcado só para o dia da leitura.
 */
export async function lerEncarte(rede, pags, { key, cache, hoje, log = console.log }) {
  const produtos = [];
  let lidas = 0, falhas = 0;
  for (const [i, p] of pags.entries()) {
    let c = cache[p.url];
    if (!c) {
      if (!key) { falhas++; continue; }
      if (lidas || i) await sleep(CRAWL);
      try {
        const r = await lerPagina(key, p.url, { log });
        c = cache[p.url] = { lidoEm: hoje, modelo: r.modelo, produtos: r.produtos };
        lidas++;
        log(`${rede} página ${i + 1}/${pags.length}: ${r.produtos.length} produtos (${r.modelo})`);
      } catch (e) {
        falhas++;
        log(`${rede} página ${i + 1}/${pags.length}: ${e.message}`);
        continue;
      }
    }
    for (const x of c.produtos) produtos.push({ ...x, pag: p });
  }
  const itens = {};
  for (const cat of CATALOGO) {
    const cand = produtos
      .filter((x) => !x.pag.ate || x.pag.ate >= hoje)
      .map((x) => ({
        nome: x.nome, preco: x.preco, porPeso: !!x.por_kg, link: x.pag.url,
        extra: {
          validFrom: x.pag.de, validTo: x.pag.ate, sourceRef: x.pag.ref,
          wholesale: x.preco_atacado > 0 && x.qtd_atacado > 1 && x.preco_atacado < x.preco ? { minQty: x.qtd_atacado, price: x.preco_atacado } : undefined,
          limitPerCustomer: x.limite > 0 ? x.limite : undefined,
          requiresCard: x.so_cartao || undefined,
        },
      }));
    const ofs = escolher(cat, cand);
    if (ofs.length) itens[cat.id] = ofs;
  }
  return { itens, paginas: pags.length, lidas, falhas, produtos: produtos.length };
}

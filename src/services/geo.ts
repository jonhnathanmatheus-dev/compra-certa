// Localização: ViaCEP/BrasilAPI (CEP), Nominatim (coordenadas), Overpass (mercados), OSRM (rota de carro).
// Todas gratuitas; respeitamos os limites com cache e poucas chamadas.
import type { Place, Store, TravelMatrix } from '../core/types';
import { approxLeg, haversineKm } from '../core/geo';

const NOMINATIM = 'https://nominatim.openstreetmap.org';
let lastNominatim = 0;
async function nominatim(path: string): Promise<any> {
  // limite de uso: no máximo 1 pedido por segundo
  const wait = lastNominatim + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatim = Date.now();
  const r = await fetch(`${NOMINATIM}${path}`, { headers: { 'Accept-Language': 'pt-BR' } });
  if (!r.ok) throw new Error(`Nominatim ${r.status}`);
  return r.json();
}

export async function placeFromCep(cepRaw: string): Promise<Place> {
  const cep = cepRaw.replace(/\D/g, '');
  if (cep.length !== 8) throw new Error('CEP precisa ter 8 números.');
  let street = '', bairro = '', city = '', uf = '';
  try {
    const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
    const d = await r.json();
    if (d.erro) throw new Error('CEP não encontrado');
    street = d.logradouro; bairro = d.bairro; city = d.localidade; uf = d.uf;
  } catch {
    const r = await fetch(`https://brasilapi.com.br/api/cep/v2/${cep}`);
    if (!r.ok) throw new Error('CEP não encontrado.');
    const d = await r.json();
    street = d.street; bairro = d.neighborhood; city = d.city; uf = d.state;
  }
  const tries = [
    `/search?format=jsonv2&limit=1&country=Brazil&city=${encodeURIComponent(city)}&street=${encodeURIComponent(street)}`,
    `/search?format=jsonv2&limit=1&q=${encodeURIComponent(`${bairro}, ${city}, ${uf}, Brasil`)}`,
  ];
  for (const t of tries) {
    if (!street && t.includes('street=')) continue;
    const res = await nominatim(t);
    if (res[0]) {
      return { label: [street, bairro, `${city}/${uf}`].filter(Boolean).join(', '), lat: +res[0].lat, lon: +res[0].lon, cep };
    }
  }
  throw new Error('Não achei as coordenadas desse CEP. Tente o endereço.');
}

export async function placeFromAddress(text: string): Promise<Place> {
  const res = await nominatim(`/search?format=jsonv2&limit=1&countrycodes=br&q=${encodeURIComponent(text)}`);
  if (!res[0]) throw new Error('Endereço não encontrado.');
  return { label: res[0].display_name.split(',').slice(0, 3).join(','), lat: +res[0].lat, lon: +res[0].lon };
}

export async function placeFromGps(): Promise<Place> {
  const pos = await new Promise<GeolocationPosition>((ok, fail) =>
    navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: true, timeout: 15000 }),
  ).catch(() => { throw new Error('Não consegui usar o GPS. Confira a permissão de localização.'); });
  const { latitude: lat, longitude: lon } = pos.coords;
  let label = 'Minha localização';
  try {
    const d = await nominatim(`/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=17`);
    const a = d.address ?? {};
    label = [a.road, a.suburb, a.city].filter(Boolean).join(', ') || label;
  } catch { /* fica o rótulo genérico */ }
  return { label, lat, lon };
}

const CHAINS: Array<[RegExp, string]> = [
  [/guanabara/i, 'Guanabara'], [/assa[ií]/i, 'Assaí'], [/atacad[aã]o/i, 'Atacadão'], [/mundial/i, 'Mundial'],
  [/carrefour/i, 'Carrefour'], [/prezunic/i, 'Prezunic'], [/super ?market/i, 'Supermarket'], [/intercontinental/i, 'Intercontinental'],
];
export const chainOf = (name: string) => CHAINS.find(([r]) => r.test(name))?.[1];

function toStore(id: string, name: string, lat: number, lon: number, tags: Record<string, string>): Store {
  const addr = [tags['addr:street'], tags['addr:housenumber'], tags['addr:suburb']].filter(Boolean).join(', ');
  const chain = chainOf(name);
  return {
    // grandes redes já vêm ativas; o resto aparece para vocês ativarem se quiserem
    id, name, chain, lat, lon, address: addr || undefined, active: !!chain, kind: 'loja',
    hours: tags.opening_hours, hoursConfirmed: false, origin: 'osm',
  };
}

/** Mercados no raio. Tenta o Overpass (lista completa); se falhar, usa a busca do Nominatim. */
export async function findStores(center: Place, radiusKm: number): Promise<{ stores: Store[]; source: string }> {
  const q = `[out:json][timeout:25];nwr["shop"~"^(supermarket|wholesale)$"](around:${Math.round(radiusKm * 1000)},${center.lat},${center.lon});out center tags;`;
  try {
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: q }) });
    if (!r.ok) throw new Error(String(r.status));
    const d = await r.json();
    const stores: Store[] = d.elements.map((e: any) => {
      const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
      const t = e.tags ?? {};
      return toStore(`osm-${e.type}-${e.id}`, t.name || t.brand || 'Mercado sem nome', lat, lon, t);
    });
    return { stores, source: 'OpenStreetMap (Overpass)' };
  } catch {
    const dLat = radiusKm / 111, dLon = radiusKm / (111 * Math.cos((center.lat * Math.PI) / 180));
    const vb = [center.lon - dLon, center.lat + dLat, center.lon + dLon, center.lat - dLat].join(',');
    const res = await nominatim(`/search?format=jsonv2&q=${encodeURIComponent('[supermarket]')}&viewbox=${vb}&bounded=1&limit=50&extratags=1&addressdetails=1`);
    const stores = (res as any[])
      .map((e) => {
        const ex = e.extratags ?? {}, a = e.address ?? {};
        return toStore(`osm-${e.osm_type}-${e.osm_id}`, e.name || 'Mercado sem nome', +e.lat, +e.lon, {
          ...ex, 'addr:street': a.road, 'addr:housenumber': a.house_number, 'addr:suburb': a.suburb,
        });
      })
      .filter((s) => haversineKm(center.lat, center.lon, s.lat, s.lon) <= radiusKm);
    return { stores, source: 'OpenStreetMap (Nominatim, pode faltar algum)' };
  }
}

/** Distâncias de carro casa↔mercados e entre mercados (uma chamada só ao OSRM). */
export async function travelMatrix(home: Place, stores: Store[]): Promise<TravelMatrix> {
  const pts = [{ id: 'casa', lat: home.lat, lon: home.lon }, ...stores.filter((s) => s.kind === 'loja')];
  const m: TravelMatrix = {};
  if (pts.length < 2) return m;
  try {
    if (pts.length > 60) throw new Error('muitos pontos');
    const coords = pts.map((p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
    const r = await fetch(`https://router.project-osrm.org/table/v1/driving/${coords}?annotations=distance,duration`);
    const d = await r.json();
    if (d.code !== 'Ok') throw new Error(d.code);
    pts.forEach((a, i) => pts.forEach((b, j) => {
      if (i === j) return;
      const dist = d.distances[i][j], dur = d.durations[i][j];
      m[`${a.id}>${b.id}`] = dist == null ? approxLeg(a.lat, a.lon, b.lat, b.lon) : { km: dist / 1000, min: dur / 60, approx: false };
    }));
  } catch {
    pts.forEach((a) => pts.forEach((b) => { if (a !== b) m[`${a.id}>${b.id}`] = approxLeg(a.lat, a.lon, b.lat, b.lon); }));
  }
  return m;
}

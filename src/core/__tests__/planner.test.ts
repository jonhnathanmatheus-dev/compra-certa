import { describe, expect, it } from 'vitest';
import { plan, type PlanInput } from '../planner';
import { bestOffer, isValidOn } from '../pricing';
import { parseHours, openDuring } from '../hours';
import type { ListItem, PriceEntry, Settings, Store } from '../types';

// 21/12/2026 é uma segunda-feira
const TODAY = '2026-12-21';

const settings = (over: Partial<Settings> = {}): Settings => ({
  kmPerLiter: 10, fuelPrice: 6, timeValuePerHour: null, maxTrips: 2, minSavings: 30,
  maxDaysBetweenTrips: 3, minutesPerStore: 45, ignoreCardPrices: true, radiusKm: 8, horizonDays: 14,
  // segunda a sábado à noite
  slots: [1, 2, 3, 4, 5, 6].map((w) => ({ weekday: w, period: 'noite' as const, who: 'Juntos' })),
  ...over,
});

const store = (id: string, name: string, extra: Partial<Store> = {}): Store => ({
  id, name, lat: -22.88, lon: -43.54, active: true, kind: 'loja', origin: 'manual', hours: 'Mo-Su 07:00-22:00', hoursConfirmed: true, ...extra,
});

const item = (id: string, extra: Partial<ListItem> = {}): ListItem => ({
  id, name: id, category: 'Mercearia', qty: 1, unit: 'un', brandMode: 'troca', urgent: false, checked: true, ...extra,
});

let n = 0;
const price = (itemId: string, storeId: string, value: number, extra: Partial<PriceEntry> = {}): PriceEntry => ({
  id: `p${n++}`, itemId, storeId, packSize: 1, packUnit: 'un', price: value, source: 'CONFIRMADO', seenAt: TODAY, ...extra,
});

/** Matriz com distância fixa: casa↔X = kmX, entre lojas = 3 km. */
function travel(km: Record<string, number>) {
  const t: PlanInput['travel'] = {};
  for (const [s, k] of Object.entries(km)) {
    t[`casa>${s}`] = { km: k, min: k * 2, approx: false };
    t[`${s}>casa`] = { km: k, min: k * 2, approx: false };
    for (const o of Object.keys(km)) if (o !== s) t[`${s}>${o}`] = { km: 3, min: 6, approx: false };
  }
  return t;
}

const base = (over: Partial<PlanInput>): PlanInput => ({
  items: [], stores: [], prices: [], settings: settings(), home: { label: 'casa', lat: -22.88, lon: -43.54 },
  travel: travel({ X: 5, Y: 5, Z: 5 }), today: TODAY, ...over,
});

describe('regras de preço', () => {
  it('compara por kg: 5 kg em pacote de 5 kg vs dois de 2 kg + um de 1 kg', () => {
    const it5 = item('arroz', { qty: 5, unit: 'kg' });
    const a = bestOffer(it5, [price('arroz', 'X', 25, { packSize: 5, packUnit: 'kg' })], TODAY, settings()).offer!;
    expect(a.cost).toBe(25);
    const b = bestOffer(it5, [price('arroz', 'X', 6, { packSize: 1000, packUnit: 'g' })], TODAY, settings()).offer!;
    expect(b.packs).toBe(5);
    expect(b.cost).toBe(30);
  });

  it('não mistura unidades diferentes (kg com litro)', () => {
    const r = bestOffer(item('leite', { qty: 6, unit: 'L' }), [price('leite', 'X', 5, { packSize: 1, packUnit: 'kg' })], TODAY, settings());
    expect(r.offer).toBeNull();
  });

  it('atacado só vale se atingir a quantidade mínima', () => {
    const p = price('oleo', 'X', 8, { wholesale: { minQty: 6, price: 7 } });
    expect(bestOffer(item('oleo', { qty: 5 }), [p], TODAY, settings()).offer!.cost).toBe(40);
    expect(bestOffer(item('oleo', { qty: 6 }), [p], TODAY, settings()).offer!.cost).toBe(42);
  });

  it('respeita limite por cliente: o excedente vai pelo preço normal', () => {
    const promo = price('cafe', 'X', 10, { limitPerCustomer: 2, source: 'ENCARTE', validTo: TODAY });
    const normal = price('cafe', 'X', 15);
    const r = bestOffer(item('cafe', { qty: 4 }), [promo, normal], TODAY, settings()).offer!;
    expect(r.cost).toBe(2 * 10 + 2 * 15);
  });

  it('sem preço normal, a oferta com limite não cobre a quantidade toda', () => {
    const promo = price('cafe', 'X', 10, { limitPerCustomer: 2 });
    expect(bestOffer(item('cafe', { qty: 4 }), [promo], TODAY, settings()).offer).toBeNull();
  });

  it('ignora preço com cartão da loja por padrão, mas avisa', () => {
    const card = price('sabao', 'X', 9, { requiresCard: true });
    const normal = price('sabao', 'X', 12);
    const r = bestOffer(item('sabao'), [card, normal], TODAY, settings());
    expect(r.offer!.cost).toBe(12);
    expect(r.cardCheaper).toBe(true);
    expect(bestOffer(item('sabao'), [card, normal], TODAY, settings({ ignoreCardPrices: false })).offer!.cost).toBe(9);
  });

  it('oferta só vale no dia da ida (validade)', () => {
    const p = price('x', 'X', 5, { source: 'ENCARTE', validFrom: '2026-12-21', validTo: '2026-12-23' });
    expect(isValidOn(p, '2026-12-23')).toBe(true);
    expect(isValidOn(p, '2026-12-24')).toBe(false);
    expect(isValidOn(p, '2026-12-20')).toBe(false);
  });

  it('preço do iFood só vale no dia em que foi visto', () => {
    const p = price('x', 'F', 5, { source: 'IFOOD' });
    expect(isValidOn(p, TODAY)).toBe(true);
    expect(isValidOn(p, '2026-12-22')).toBe(false);
  });

  it('marca específica só aceita a marca pedida', () => {
    const it1 = item('leite', { brandMode: 'especifica', brand: 'Itambé' });
    const r = bestOffer(it1, [price('leite', 'X', 4, { brand: 'Outra' }), price('leite', 'X', 5, { brand: 'itambé' })], TODAY, settings());
    expect(r.offer!.cost).toBe(5);
  });

  it('produto por peso paga exatamente a quantidade', () => {
    const r = bestOffer(item('carne', { qty: 1.5, unit: 'kg' }), [price('carne', 'X', 40, { packSize: 1, packUnit: 'kg', soldByWeight: true })], TODAY, settings());
    expect(r.offer!.cost).toBe(60);
  });
});

describe('horários', () => {
  it('lê o formato do OpenStreetMap', () => {
    const w = parseHours('Mo-Sa 08:00-22:00; Su 08:00-18:00')!;
    expect(w[0]).toEqual([[480, 1080]]);
    expect(openDuring('Mo-Sa 08:00-22:00; Su 08:00-18:00', 0, 'noite')).toBe(false);
    expect(openDuring('Mo-Sa 08:00-22:00; Su 08:00-18:00', 1, 'noite')).toBe(true);
    expect(openDuring(undefined, 1, 'noite')).toBeNull();
    expect(openDuring('texto estranho', 1, 'noite')).toBeNull();
  });
});

describe('cálculo do plano', () => {
  const stores = [store('X', 'Mercado X'), store('Y', 'Mercado Y')];

  it('uma ida num mercado quando dividir não compensa o mínimo', () => {
    const items = [item('a'), item('b')];
    // dividir economizaria R$ 5 em produtos, menos combustível extra: abaixo dos R$ 30
    const prices = [price('a', 'X', 10), price('b', 'X', 10), price('a', 'Y', 5), price('b', 'Y', 16)];
    const r = plan(base({ items, stores, prices }));
    expect(r.best!.kind).toBe('A');
    expect(r.best!.trips[0].storeIds).toEqual(['X']);
    expect(r.why).toContain('Uma ida só');
  });

  it('dois mercados na mesma saída quando a economia líquida passa do mínimo', () => {
    const items = [item('a'), item('b')];
    const prices = [price('a', 'X', 100), price('b', 'X', 200), price('a', 'Y', 200), price('b', 'Y', 100)];
    const r = plan(base({ items, stores, prices }));
    expect(r.best!.kind).toBe('B');
    expect(r.best!.productsCost).toBe(200);
    // casa>X 5 + X>Y 3 + Y>casa 5 = 13 km / 10 km/l * R$ 6
    expect(r.best!.fuelCost).toBeCloseTo(7.8);
    expect(r.simplerNote).toContain('Mais simples');
  });

  it('não recomenda segunda parada se a economia é menor que o mínimo', () => {
    const items = [item('a'), item('b')];
    const prices = [price('a', 'X', 100), price('b', 'X', 120), price('a', 'Y', 120), price('b', 'Y', 100)];
    const r = plan(base({ items, stores, prices }));
    expect(r.best!.kind).toBe('A');
  });

  it('duas idas em dias diferentes quando a oferta de cada mercado é em dias diferentes', () => {
    const items = [item('carne'), item('verdura')];
    const prices = [
      price('carne', 'X', 300), price('verdura', 'X', 300), price('carne', 'Y', 300), price('verdura', 'Y', 300),
      // terça no X: carne em oferta; quinta no Y: verdura em oferta (só 2 dias de distância)
      price('carne', 'X', 100, { source: 'ENCARTE', validFrom: '2026-12-22', validTo: '2026-12-22' }),
      price('verdura', 'Y', 100, { source: 'ENCARTE', validFrom: '2026-12-24', validTo: '2026-12-24' }),
    ];
    const r = plan(base({ items, stores, prices }));
    expect(r.best!.kind).toBe('C');
    expect(r.best!.trips.map((t) => t.date)).toEqual(['2026-12-22', '2026-12-24']);
    expect(r.best!.productsCost).toBe(200);
  });

  it('não junta idas com mais de 3 dias de distância', () => {
    const items = [item('carne'), item('verdura')];
    const prices = [
      price('carne', 'X', 300), price('verdura', 'X', 300), price('carne', 'Y', 300), price('verdura', 'Y', 300),
      price('carne', 'X', 100, { source: 'ENCARTE', validFrom: '2026-12-22', validTo: '2026-12-22' }),
      price('verdura', 'Y', 100, { source: 'ENCARTE', validFrom: '2026-12-26', validTo: '2026-12-26' }),
    ];
    const r = plan(base({ items, stores, prices }));
    expect(r.best!.kind).not.toBe('C');
  });

  it('oferta fora da validade no dia da ida não entra', () => {
    const items = [item('a')];
    const prices = [price('a', 'X', 50), price('a', 'X', 10, { source: 'ENCARTE', validTo: '2026-12-20', seenAt: '2026-12-18' })];
    const r = plan(base({ items, stores: [stores[0]], prices }));
    expect(r.best!.productsCost).toBe(50);
  });

  it('só considera dias da nossa agenda (domingo fora)', () => {
    const items = [item('a')];
    const prices = [price('a', 'X', 50), price('a', 'X', 10, { source: 'ENCARTE', validFrom: '2026-12-27', validTo: '2026-12-27' })];
    const r = plan(base({ items, stores: [stores[0]], prices }));
    expect(r.best!.productsCost).toBe(50);
  });

  it('mercado com menos itens com preço não parece mais barato', () => {
    const items = ['a', 'b', 'c', 'd'].map((x) => item(x));
    const prices = [
      // X tem tudo a 10 = 40
      ...['a', 'b', 'c', 'd'].map((x) => price(x, 'X', 10)),
      // Y só tem "a", a 9: soma 9, mas faltam 3 itens
      price('a', 'Y', 9),
    ];
    const r = plan(base({ items, stores, prices, settings: settings({ maxTrips: 1 }) }));
    expect(r.best!.trips[0].storeIds).toEqual(['X']);
    expect(r.coverage).toBe(1);
  });

  it('mostra cobertura e avisa quando é fraca (< 70%)', () => {
    const items = ['a', 'b', 'c', 'd'].map((x) => item(x));
    const prices = [price('a', 'X', 10), price('b', 'X', 10)];
    const r = plan(base({ items, stores: [stores[0]], prices }));
    expect(r.best!.coveredIds.length).toBe(2);
    expect(r.unpricedIds).toEqual(['c', 'd']);
    expect(r.weak).toBe(true);
    expect(r.warnings.join(' ')).toContain('Recomendação fraca');
  });

  it('itens urgentes saem do plano do mês e viram compra de hoje perto de casa', () => {
    const items = [item('leite', { urgent: true }), item('arroz')];
    const prices = [price('leite', 'X', 5), price('leite', 'Y', 4.5), price('arroz', 'X', 25), price('arroz', 'Y', 25)];
    const r = plan(base({ items, stores, prices, travel: travel({ X: 1, Y: 20 }) }));
    expect(r.best!.lines.map((l) => l.itemId)).toEqual(['arroz']);
    // Y é R$ 0,50 mais barato, mas 38 km a mais de carro
    expect(r.urgent!.storeId).toBe('X');
    expect(r.urgent!.sentence).toContain('Urgente');
  });

  it('pedido por app de entrega entra com as taxas', () => {
    const items = [item('a')];
    const ifood = store('F', 'iFood Mercado', { kind: 'entrega', deliveryFee: 8, serviceFee: 2 });
    const prices = [price('a', 'X', 100), price('a', 'F', 80, { source: 'IFOOD' })];
    const r = plan(base({ items, stores: [stores[0], ifood], prices }));
    expect(r.best!.kind).toBe('D');
    expect(r.best!.total).toBe(90);
  });

  it('frase final no formato da decisão pronta', () => {
    const items = [item('a'), item('b')];
    const prices = [price('a', 'X', 100), price('b', 'X', 200), price('a', 'Y', 200), price('b', 'Y', 100)];
    const r = plan(base({ items, stores, prices }));
    expect(r.sentence).toMatch(/^O melhor plano é .+: cerca de R\$\s?\d/);
    expect(r.sentence).toContain('Tudo no');
  });

  it('50 itens, 10 mercados, 14 dias: plano em menos de 2 segundos', () => {
    const items = Array.from({ length: 50 }, (_, i) => item(`i${i}`));
    const ss = Array.from({ length: 10 }, (_, i) => store(`S${i}`, `Loja ${i}`));
    const km: Record<string, number> = {};
    ss.forEach((s, i) => (km[s.id] = 2 + i));
    const prices: PriceEntry[] = [];
    for (const it of items) for (const s of ss) {
      prices.push(price(it.id, s.id, 5 + ((it.id.length * 7 + s.id.charCodeAt(1)) % 11)));
      prices.push(price(it.id, s.id, 3, { source: 'ENCARTE', validFrom: '2026-12-23', validTo: '2026-12-25' }));
    }
    const r = plan(base({ items, stores: ss, prices, travel: travel(km) }));
    expect(r.ok).toBe(true);
    expect(r.elapsedMs).toBeLessThan(2000);
  });
});

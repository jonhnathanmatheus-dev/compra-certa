import { describe, it, expect } from 'vitest';
import { tamanho, contagem, porQuilo } from '../medidas.mjs';
import { converter, escolher } from '../escolher.mjs';
import { porId } from '../catalogo.mjs';

describe('medidas', () => {
  it('lê tamanho em kg, g, L e ml', () => {
    expect(tamanho('Arroz Palmares Original 5Kg')).toMatchObject({ base: 5, dim: 'kg', mult: 1 });
    expect(tamanho('Café Pilão 500g').base).toBeCloseTo(0.5);
    expect(tamanho('Óleo de Soja Liza 900ml')).toMatchObject({ dim: 'L' });
    expect(tamanho('Óleo de Soja Liza 900ml').base).toBeCloseTo(0.9);
    expect(tamanho('Batata Pré-Frita McCain 1,5kg').base).toBeCloseTo(1.5);
    expect(tamanho('Leite Integral 1L Caixa com 12')).toMatchObject({ base: 1, mult: 12 });
    expect(tamanho('Refrigerante 6x2L')).toMatchObject({ base: 2, mult: 6 });
  });
  it('conta rolos, ovos e "leve x pague y"', () => {
    expect(contagem('Papel Higiênico Neve 30m 12 rolos')).toBe(12);
    expect(contagem('Papel Higiênico Neve Folha Dupla 30m LV 24 PG 21 rolos')).toBe(24);
    expect(contagem('Papel Higiênico Mimmo Leve 16 Pague 15')).toBe(16);
    expect(contagem('Ovos Prezunic Grande Branco c/ 20 Unidades')).toBe(20);
    expect(contagem('Ovo Branco Grande 30 un')).toBe(30);
    expect(contagem('Sabonete Lux 85g')).toBe(1);
  });
  it('reconhece venda por quilo', () => {
    expect(porQuilo('Batata Lavada Quilo')).toBe(true);
    expect(porQuilo('Peito de Frango com Osso Resfriado Preço por quilo')).toBe(true);
    expect(porQuilo('Arroz 5kg')).toBe(false);
  });
});

describe('escolha de produtos', () => {
  it('aceita o produto certo e recusa o parecido', () => {
    const arroz = porId.p01;
    expect(converter(arroz, { nome: 'Arroz Branco Tio João Tipo 1 5kg', preco: 24.9 })).toMatchObject({ packSize: 5, packUnit: 'kg', price: 24.9 });
    expect(converter(arroz, { nome: 'Arroz Integral Tio João 1kg', preco: 9 })).toBeNull();
    expect(converter(porId.p31, { nome: 'Batata Palha Yoki 105g', preco: 9.49 })).toBeNull();
    expect(converter(porId.p36, { nome: 'Bailarina Cenoura com Chocolate', preco: 44.99, porPeso: true })).toBeNull();
  });
  it('produto vendido por peso vira preço por kg', () => {
    expect(converter(porId.p31, { nome: 'Batata Inglesa', preco: 8.99, porPeso: true })).toMatchObject({ packSize: 1, packUnit: 'kg', soldByWeight: true });
  });
  it('item contado usa o número de unidades do pacote', () => {
    expect(converter(porId.p46, { nome: 'Papel Higiênico Neve 30m 12 rolos', preco: 20.95 })).toMatchObject({ packSize: 12, packUnit: 'un' });
    expect(converter(porId.p19, { nome: 'Ovo Branco Grande 30 un', preco: 17.9 })).toMatchObject({ packSize: 30 });
    expect(converter(porId.p19, { nome: 'Kinder Ovo 2 Unidades', preco: 16.5 })).toBeNull();
  });
  it('ordena pelo preço por kg e corta valores absurdos', () => {
    const r = escolher(porId.p03, [
      { nome: 'Açúcar Refinado União 1kg', preco: 4.49 },
      { nome: 'Açúcar Refinado Caravelas 1kg', preco: 3.99 },
      { nome: 'Açúcar Refinado Alto Alegre 5kg', preco: 18.9 },
      { nome: 'Açúcar Refinado Erro 5kg', preco: 0.5 },
    ]);
    expect(r.map((o) => o.price)).toEqual([18.9, 3.99, 4.49]);
  });
  it('encarte leva validade, atacado e cartão', () => {
    const [o] = escolher(porId.p05, [{ nome: 'Óleo de Soja Soya 900ml', preco: 6.99, extra: { validTo: '2026-12-21', wholesale: { minQty: 6, price: 6.49 }, requiresCard: true } }]);
    expect(o).toMatchObject({ validTo: '2026-12-21', wholesale: { minQty: 6, price: 6.49 }, requiresCard: true });
  });
});

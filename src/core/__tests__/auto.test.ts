import { describe, it, expect } from 'vitest';
import { precosAuto, type AutoData } from '../../auto';
import type { ListItem, PriceEntry, Store } from '../types';

const item = (id: string, name: string): ListItem => ({ id, name, category: 'x', qty: 5, unit: 'kg', brandMode: 'troca', urgent: false, checked: true });
const loja = (id: string, chain?: string): Store => ({ id, name: id, chain, lat: 0, lon: 0, active: true, kind: 'loja', origin: 'osm' });
const d: AutoData = {
  versao: 1, geradoEm: '2026-12-18T09:00:00Z', dia: '2026-12-18', catalogo: { p01: 'Arroz branco tipo 1' },
  redes: {
    Atacadão: { tipo: 'ONLINE', ok: true, dia: '2026-12-18', itens: { p01: [{ nome: 'Arroz X 5kg', price: 21.5, packSize: 5, packUnit: 'kg', link: 'https://x' }] } },
    Assaí: { tipo: 'ENCARTE', ok: true, dia: '2026-12-18', itens: { p01: [{ nome: 'Arroz Y 5kg', price: 19.9, packSize: 5, packUnit: 'kg', validTo: '2026-12-20' }] } },
  },
};

describe('preços automáticos no app', () => {
  it('vale para todos os mercados da rede e só para eles', () => {
    const r = precosAuto(d, [item('p01', 'Arroz branco tipo 1')], [loja('a1', 'Atacadão'), loja('a2', 'Atacadão'), loja('g', 'Guanabara'), loja('z')], []);
    expect(r.map((p) => p.storeId).sort()).toEqual(['a1', 'a2']);
    expect(r[0]).toMatchObject({ source: 'ONLINE', price: 21.5, auto: true, seenAt: '2026-12-18', validTo: '2026-12-25' });
  });
  it('encontra o item pelo nome, mesmo criado por vocês', () => {
    const r = precosAuto(d, [item('abc123', 'arroz branco TIPO 1')], [loja('s', 'Assaí')], []);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ source: 'ENCARTE', validTo: '2026-12-20', itemId: 'abc123' });
  });
  it('preço digitado depois da coleta tem prioridade', () => {
    const meu: PriceEntry = { id: 'm', itemId: 'p01', storeId: 'a1', packSize: 5, packUnit: 'kg', price: 23, source: 'CONFIRMADO', seenAt: '2026-12-18' };
    const r = precosAuto(d, [item('p01', 'Arroz branco tipo 1')], [loja('a1', 'Atacadão')], [meu]);
    expect(r).toHaveLength(0);
  });
  it('sem arquivo, sem preço automático', () => {
    expect(precosAuto(null, [item('p01', 'Arroz')], [loja('a1', 'Atacadão')], [])).toEqual([]);
  });
});

import type { ListItem, Unit } from '../core/types';

export const CATEGORIES = ['Mercearia', 'Laticínios e frios', 'Carnes', 'Hortifrúti', 'Padaria', 'Bebidas', 'Limpeza', 'Higiene', 'Outros'];

// Lista inicial: 50 itens comuns de uma compra do mês. Só nomes e quantidades — nenhum preço.
const RAW: Array<[string, string, number, Unit]> = [
  ['Mercearia', 'Arroz branco tipo 1', 5, 'kg'],
  ['Mercearia', 'Feijão preto', 2, 'kg'],
  ['Mercearia', 'Açúcar refinado', 2, 'kg'],
  ['Mercearia', 'Café torrado e moído', 1, 'kg'],
  ['Mercearia', 'Óleo de soja', 1.8, 'L'],
  ['Mercearia', 'Macarrão espaguete', 2, 'kg'],
  ['Mercearia', 'Farinha de trigo', 1, 'kg'],
  ['Mercearia', 'Farinha de mandioca', 1, 'kg'],
  ['Mercearia', 'Sal refinado', 1, 'kg'],
  ['Mercearia', 'Fubá', 1, 'kg'],
  ['Mercearia', 'Molho de tomate', 6, 'un'],
  ['Mercearia', 'Milho em conserva', 3, 'un'],
  ['Mercearia', 'Sardinha em lata', 3, 'un'],
  ['Mercearia', 'Biscoito cream cracker', 3, 'un'],
  ['Mercearia', 'Achocolatado em pó', 0.8, 'kg'],
  ['Mercearia', 'Leite condensado', 2, 'un'],
  ['Mercearia', 'Vinagre', 1, 'L'],
  ['Laticínios e frios', 'Leite UHT integral', 12, 'L'],
  ['Laticínios e frios', 'Ovos', 30, 'un'],
  ['Laticínios e frios', 'Margarina', 0.5, 'kg'],
  ['Laticínios e frios', 'Queijo muçarela fatiado', 0.5, 'kg'],
  ['Laticínios e frios', 'Presunto fatiado', 0.5, 'kg'],
  ['Laticínios e frios', 'Requeijão', 2, 'un'],
  ['Laticínios e frios', 'Iogurte', 4, 'un'],
  ['Laticínios e frios', 'Creme de leite', 3, 'un'],
  ['Carnes', 'Peito de frango', 3, 'kg'],
  ['Carnes', 'Coxa e sobrecoxa', 2, 'kg'],
  ['Carnes', 'Carne moída', 2, 'kg'],
  ['Carnes', 'Acém', 2, 'kg'],
  ['Carnes', 'Linguiça toscana', 1, 'kg'],
  ['Hortifrúti', 'Batata', 3, 'kg'],
  ['Hortifrúti', 'Cebola', 2, 'kg'],
  ['Hortifrúti', 'Tomate', 2, 'kg'],
  ['Hortifrúti', 'Alho', 0.3, 'kg'],
  ['Hortifrúti', 'Banana', 2, 'kg'],
  ['Hortifrúti', 'Cenoura', 1, 'kg'],
  ['Padaria', 'Pão de forma', 4, 'un'],
  ['Bebidas', 'Refrigerante', 8, 'L'],
  ['Limpeza', 'Detergente líquido', 2.5, 'L'],
  ['Limpeza', 'Sabão em pó', 2, 'kg'],
  ['Limpeza', 'Amaciante', 2, 'L'],
  ['Limpeza', 'Água sanitária', 2, 'L'],
  ['Limpeza', 'Desinfetante', 2, 'L'],
  ['Limpeza', 'Esponja de louça', 4, 'un'],
  ['Limpeza', 'Saco de lixo (rolo)', 2, 'un'],
  ['Higiene', 'Papel higiênico (rolo)', 24, 'un'],
  ['Higiene', 'Sabonete', 6, 'un'],
  ['Higiene', 'Creme dental', 3, 'un'],
  ['Higiene', 'Shampoo', 1, 'un'],
  ['Higiene', 'Desodorante', 2, 'un'],
];

export function seedItems(): ListItem[] {
  return RAW.map(([category, name, qty, unit], i) => ({
    id: `p${String(i + 1).padStart(2, '0')}`, name, category, qty, unit, brandMode: 'troca', urgent: false, checked: true,
  }));
}

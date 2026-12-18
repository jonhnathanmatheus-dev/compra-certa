// Tipos centrais do Compra Certa. Tudo que é dado da família fica dentro de um "FamilyData".

export type Unit = 'kg' | 'g' | 'L' | 'ml' | 'un';
export type BaseUnit = 'kg' | 'L' | 'un';

/** Selo de cada preço. */
export type PriceSource = 'CONFIRMADO' | 'ENCARTE' | 'ONLINE' | 'ESTIMADO' | 'IFOOD';

export type ISODate = string; // 'AAAA-MM-DD'

export interface ListItem {
  id: string;
  name: string;
  category: string;
  qty: number;
  unit: Unit;
  /** 'especifica' = só a marca indicada; 'troca' = aceita qualquer marca. */
  brandMode: 'especifica' | 'troca';
  brand?: string;
  urgent: boolean;
  /** Quadradinho: entra na compra deste mês. */
  checked: boolean;
}

export interface PriceEntry {
  id: string;
  itemId: string;
  storeId: string;
  brand?: string;
  /** Tamanho da embalagem (ex.: 5 kg, 900 ml, 1 un). */
  packSize: number;
  packUnit: Unit;
  /** Vendido a granel / por peso: paga exatamente a quantidade. */
  soldByWeight?: boolean;
  /** Preço de UMA embalagem (ou do packSize, se por peso). */
  price: number;
  source: PriceSource;
  /** Dia em que o preço foi visto/registrado. */
  seenAt: ISODate;
  validFrom?: ISODate;
  validTo?: ISODate;
  /** Preço de atacado: vale a partir de minQty embalagens. */
  wholesale?: { minQty: number; price: number };
  /** Limite de embalagens por cliente neste preço. */
  limitPerCustomer?: number;
  /** Preço só com cartão/app da loja. */
  requiresCard?: boolean;
  /** Onde conferir: link, nome do encarte, nota, etc. */
  sourceRef?: string;
  /** Nome do produto como aparece no site/encarte (preços automáticos). */
  label?: string;
  /** Link do produto (preços automáticos). */
  link?: string;
  /** Veio do coletor diário: não é salvo nem sincronizado, chega todo dia de novo. */
  auto?: boolean;
}

export interface Store {
  id: string;
  name: string;
  chain?: string;
  lat: number;
  lon: number;
  address?: string;
  active: boolean;
  /** 'loja' = ir de carro; 'entrega' = pedido por app (iFood etc.). */
  kind: 'loja' | 'entrega';
  /** Horário no formato do OpenStreetMap, ex.: "Mo-Sa 08:00-22:00; Su 08:00-18:00". */
  hours?: string;
  hoursConfirmed?: boolean;
  origin: 'osm' | 'manual';
  deliveryFee?: number;
  serviceFee?: number;
}

export type Period = 'manha' | 'tarde' | 'noite';
export interface Slot { weekday: number; period: Period; who: string }

export interface Settings {
  kmPerLiter: number;
  fuelPrice: number | null;
  timeValuePerHour: number | null;
  maxTrips: 1 | 2;
  minSavings: number;
  maxDaysBetweenTrips: number;
  minutesPerStore: number;
  ignoreCardPrices: boolean;
  radiusKm: number;
  horizonDays: number;
  slots: Slot[];
}

export interface Place { label: string; lat: number; lon: number; cep?: string }

export interface TravelLeg { km: number; min: number; approx: boolean }
/** Matriz de deslocamento: chave `${de}>${para}`, com 'casa' para o ponto de partida. */
export type TravelMatrix = Record<string, TravelLeg>;

export interface Trip { date: ISODate; storeIds: string[] }

export interface Line {
  itemId: string;
  storeId: string;
  date: ISODate;
  cost: number;
  packs: number;
  entryId: string;
  notes: string[];
}

export interface PlanEval {
  kind: 'A' | 'B' | 'C' | 'D';
  trips: Trip[];
  productsCost: number;
  fuelCost: number;
  timeCost: number;
  fees: number;
  travelKm: number;
  total: number;
  /** Total usado só para comparar planos (inclui referência dos itens que faltam). */
  score: number;
  lines: Line[];
  coveredIds: string[];
  missingIds: string[];
  warnings: string[];
}

export interface UrgentPlan {
  storeId: string | null;
  itemIds: string[];
  productsCost: number;
  travelCost: number;
  coveredIds: string[];
  missingIds: string[];
  sentence: string;
}

export interface PlanResult {
  ok: boolean;
  best: PlanEval | null;
  simplest: PlanEval | null;
  todaySingle: PlanEval | null;
  alternatives: PlanEval[];
  urgent: UrgentPlan | null;
  listCount: number;
  coverage: number;
  weak: boolean;
  unpricedIds: string[];
  sentence: string;
  headline: string;
  compareNote: string;
  why: string;
  simplerNote: string;
  warnings: string[];
  elapsedMs: number;
}

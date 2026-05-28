/**
 * SKU Master — loaded at runtime from Uveraa_SKU_Master_List.xlsx (see skuMasterLoader.ts).
 */

export type { CostType, SkuEntry } from './skuMasterTypes';
export {
  ensureSkuMasterLoaded,
  getSkuMaster,
  getSkuMasterSourcePath,
  invalidateSkuMasterCache,
  loadSkuMasterFromExcel,
  resolveSkuMasterXlsxPath,
} from './skuMasterLoader';

import type { CostType, SkuEntry } from './skuMasterTypes';
import { getSkuMaster } from './skuMasterLoader';

const DAYS_PER_MONTH = 30;

function masterOf(
  registry?: Record<string, SkuEntry>,
): Record<string, SkuEntry> {
  return registry ?? getSkuMaster();
}

/** Compute the monthly cost or MRP for a single SKU. */
function monthlyAmount(
  unitPrice: number,
  costType: CostType,
  dailyUnits: number,
): number {
  if (costType === 'PER_KG') {
    return (unitPrice / 1000) * dailyUnits * DAYS_PER_MONTH;
  }
  return unitPrice * dailyUnits * DAYS_PER_MONTH;
}

/** Parse daily dose from stack text (e.g. "1 tablet/day", "2 g/day"). */
export function parseDailyUnitsFromDosage(
  dosagePerDay: string | undefined,
  fallback: number,
): number {
  if (!dosagePerDay?.trim()) return fallback;
  const m = dosagePerDay.match(/([\d.]+)/);
  if (!m) return fallback;
  const n = parseFloat(m[1]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function monthlyQuantity(sku: SkuEntry, dailyUnits: number): number {
  return Math.round(dailyUnits * DAYS_PER_MONTH);
}

export function periodQuantity(
  sku: SkuEntry,
  dailyUnits: number,
  days: number,
): number {
  const d = Math.max(1, Math.round(days));
  return Math.round(dailyUnits * d);
}

export function periodAmount(
  unitPrice: number,
  costType: CostType,
  dailyUnits: number,
  days: number,
): number {
  const d = Math.max(1, Math.round(days));
  if (costType === 'PER_KG') {
    return (unitPrice / 1000) * dailyUnits * d;
  }
  return unitPrice * dailyUnits * d;
}

export function periodCOGSWithDailyUnits(
  skuCode: string,
  dailyUnits: number,
  days: number,
  registry?: Record<string, SkuEntry>,
): number {
  const sku = masterOf(registry)[skuCode];
  if (!sku) return 0;
  return Math.round(periodAmount(sku.costPerUnit, sku.costType, dailyUnits, days));
}

export function periodCompetitionMRPWithDailyUnits(
  skuCode: string,
  dailyUnits: number,
  days: number,
  registry?: Record<string, SkuEntry>,
): number {
  const sku = masterOf(registry)[skuCode];
  if (!sku) return 0;
  return Math.round(
    periodAmount(sku.competitionMRPPerUnit, sku.costType, dailyUnits, days),
  );
}

export function monthlyCOGS(
  skuCode: string,
  registry?: Record<string, SkuEntry>,
): number {
  const sku = masterOf(registry)[skuCode];
  if (!sku) return 0;
  return monthlyAmount(sku.costPerUnit, sku.costType, sku.defaultDailyUnits);
}

export function monthlyCOGSWithDailyUnits(
  skuCode: string,
  dailyUnits: number,
  registry?: Record<string, SkuEntry>,
): number {
  const sku = masterOf(registry)[skuCode];
  if (!sku) return 0;
  return monthlyAmount(sku.costPerUnit, sku.costType, dailyUnits);
}

export function monthlyCompetitionMRP(
  skuCode: string,
  registry?: Record<string, SkuEntry>,
): number {
  const sku = masterOf(registry)[skuCode];
  if (!sku) return 0;
  return monthlyAmount(
    sku.competitionMRPPerUnit,
    sku.costType,
    sku.defaultDailyUnits,
  );
}

export function monthlyCompetitionMRPWithDailyUnits(
  skuCode: string,
  dailyUnits: number,
  registry?: Record<string, SkuEntry>,
): number {
  const sku = masterOf(registry)[skuCode];
  if (!sku) return 0;
  return monthlyAmount(sku.competitionMRPPerUnit, sku.costType, dailyUnits);
}

export function skuQuantityUnit(sku: SkuEntry): string {
  if (sku.costType === 'PER_KG') return 'g';
  if (sku.costType === 'PER_SACHET') return 'sachet';
  return 'tablet';
}

export function findSkuByName(
  name: string,
  registry?: Record<string, SkuEntry>,
): SkuEntry | null {
  const SKU_MASTER = masterOf(registry);
  const lower = name.toLowerCase().trim();

  if (SKU_MASTER[lower.toUpperCase()]) return SKU_MASTER[lower.toUpperCase()];

  for (const entry of Object.values(SKU_MASTER)) {
    if (entry.displayName.toLowerCase() === lower) return entry;
    if (entry.internalName.toLowerCase().includes(lower)) return entry;
    if (lower.includes(entry.displayName.toLowerCase())) return entry;
  }

  const keywords: Record<string, string> = {
    omega: 'UV-OMEGA3-E550_D350',
    'fish oil': 'UV-OMEGA3-E550_D350',
    magnesium: 'UV-MG-BIS-200MG',
    'vitamin d': 'UV-D3K2-2000IU_50MCG',
    d3: 'UV-D3K2-2000IU_50MCG',
    zinc: 'UV-ZINC-20MG',
    probiotic: 'UV-PRO-LR5_LP5_BL5_BS1',
    ashwagandha: 'UV-ASHWA-600MG',
    b12: 'UV-B12-1500MCG',
    'b-complex': 'UV-B12-1500MCG',
    'b complex': 'UV-B12-1500MCG',
    iron: 'UV-IRON25_FOL200',
    curcumin: 'UV-CUR500_BOS300_HA120',
    turmeric: 'UV-CUR500_BOS300_HA120',
    'milk thistle': 'UV-MT-300MG',
    liver: 'UV-LIVER-MT300_NAC600_Q10100',
    sleep: 'UV-SLEEP-V300_P250_C150_H50',
    theanine: 'UV-THEANINE-200MG',
    'vitamin c': 'UV-VITC-500MG',
    prebiotic: 'UV-PREB-FIBER',
    fiber: 'UV-PREB-FIBER',
    inositol: 'UV-PCOS-MI2000_DCI50_NAC600',
    pcos: 'UV-PCOS-MI2000_DCI50_NAC600',
    carnitine: 'UV-CARNITINE-1000MG',
    electrolyte: 'UV-ELECTRO-AMINO',
    creatine: 'UV-CREATINE-3G',
    multivitamin: 'UV-MVM-MENS',
    biotin: 'UV-BIOTIN-5000MCG',
    hair: 'UV-BIOTIN-5000MCG',
    nail: 'UV-BIOTIN-5000MCG',
    folate: 'UV-FOL-400MCG',
    folic: 'UV-FOL-400MCG',
    algal: 'UV-DHA-EPA-ALGAL',
    'plant omega': 'UV-DHA-EPA-ALGAL',
    'vegan omega': 'UV-DHA-EPA-ALGAL',
    'd3 5000': 'UV-D3K2-5000IU_100MCG',
    'high dose d': 'UV-D3K2-5000IU_100MCG',
  };

  for (const [kw, code] of Object.entries(keywords)) {
    if (lower.includes(kw) && SKU_MASTER[code]) return SKU_MASTER[code];
  }

  return null;
}

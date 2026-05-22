/**
 * SKU Master Data — sourced from Uveraa_SKU_Master_List.xlsx
 *
 * costPerUnit / competitionMRPPerUnit are in ₹.
 * costType indicates the unit basis.
 * defaultDailyUnits: tablets/day for PER_TABLET, grams/day for PER_KG, sachets/day for PER_SACHET.
 */

export type CostType = 'PER_TABLET' | 'PER_KG' | 'PER_SACHET';

export interface SkuEntry {
  skuCode: string;
  internalName: string;
  displayName: string;
  subText: string;
  costPerUnit: number;
  competitionMRPPerUnit: number;
  costType: CostType;
  defaultDailyUnits: number;
}

const DAYS_PER_MONTH = 30;

export const SKU_MASTER: Record<string, SkuEntry> = {
  'UV-D3K2-2000IU_50MCG': {
    skuCode: 'UV-D3K2-2000IU_50MCG',
    internalName: 'Vitamin D3 2000 IU + K2-7: 50 mcg',
    displayName: 'Vitamin D3',
    subText: 'Supports metabolic balance',
    costPerUnit: 1.2,
    competitionMRPPerUnit: 5.61,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-ASHWA-600MG': {
    skuCode: 'UV-ASHWA-600MG',
    internalName: 'Ashwagandha KSM-66 (600 mg)',
    displayName: 'Ashwagandha',
    subText: 'Supports stress resilience',
    costPerUnit: 5.14,
    competitionMRPPerUnit: 10.58,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-PRO-LR5_LP5_BL5_BS1': {
    skuCode: 'UV-PRO-LR5_LP5_BL5_BS1',
    internalName: 'Probiotic Multi-Strain',
    displayName: 'Probiotic',
    subText: 'Supports digestive balance',
    costPerUnit: 3,
    competitionMRPPerUnit: 20.48,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-ZINC-20MG': {
    skuCode: 'UV-ZINC-20MG',
    internalName: 'Zinc Bisglycinate 20 mg',
    displayName: 'Zinc',
    subText: 'Supports immune function',
    costPerUnit: 0.58,
    competitionMRPPerUnit: 7.77,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-MT-300MG': {
    skuCode: 'UV-MT-300MG',
    internalName: 'Milk Thistle - 80% Silymarin - 300 mg',
    displayName: 'Milk Thistle',
    subText: 'Supports liver function',
    costPerUnit: 2,
    competitionMRPPerUnit: 16.3,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-NAC-600MG': {
    skuCode: 'UV-NAC-600MG',
    internalName: 'NAC 600 MG',
    displayName: 'NAC',
    subText: 'Supports antioxidant pathways',
    costPerUnit: 2,
    competitionMRPPerUnit: 9.48,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-B12-1500MCG': {
    skuCode: 'UV-B12-1500MCG',
    internalName: 'B12 1500 mcg',
    displayName: 'Vitamin B12',
    subText: 'Supports red blood cell health',
    costPerUnit: 1.12,
    competitionMRPPerUnit: 6.66,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-LIVER-MT300_NAC600_Q10100': {
    skuCode: 'UV-LIVER-MT300_NAC600_Q10100',
    internalName: 'Liver Blend (Milk Thistle + NAC + CoQ10)',
    displayName: 'Liver Blend',
    subText: 'Supports liver detox pathways',
    costPerUnit: 2.9,
    competitionMRPPerUnit: 17.78,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-OMEGA3-E550_D350': {
    skuCode: 'UV-OMEGA3-E550_D350',
    internalName: 'Omega-3 Triple Strength (EPA 550 + DHA 350)',
    displayName: 'Omega-3',
    subText: 'Supports heart and cellular health',
    costPerUnit: 1.6,
    competitionMRPPerUnit: 8.82,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-MVM-MENS': {
    skuCode: 'UV-MVM-MENS',
    internalName: "Men's High Potency Multivitamin",
    displayName: 'Multivitamin (Men)',
    subText: 'Supports daily nutrient needs',
    costPerUnit: 1.12,
    competitionMRPPerUnit: 11.65,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-MVM-WOMENS': {
    skuCode: 'UV-MVM-WOMENS',
    internalName: "Women's High Potency Multivitamin",
    displayName: 'Multivitamin (Women)',
    subText: 'Supports daily nutrient needs',
    costPerUnit: 1.4,
    competitionMRPPerUnit: 10.12,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-MG-BIS-200MG': {
    skuCode: 'UV-MG-BIS-200MG',
    internalName: 'Magnesium Bisglycinate (Elemental 200 mg)',
    displayName: 'Magnesium',
    subText: 'Supports relaxation and recovery',
    costPerUnit: 1.09,
    competitionMRPPerUnit: 6.78,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-SLEEP-V300_P250_C150_H50': {
    skuCode: 'UV-SLEEP-V300_P250_C150_H50',
    internalName: 'Sleep Blend (Valerian + Passion Flower + Chamomile + Hops)',
    displayName: 'Sleep Blend',
    subText: 'Supports healthy sleep cycles',
    costPerUnit: 1.28,
    competitionMRPPerUnit: 4,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-COLL10G_C80_HA50': {
    skuCode: 'UV-COLL10G_C80_HA50',
    internalName: 'Collagen Peptides (Type I & III) + Vit C + HA',
    displayName: 'Collagen',
    subText: 'Supports skin and joint health',
    costPerUnit: 960,
    competitionMRPPerUnit: 1423,
    costType: 'PER_KG',
    defaultDailyUnits: 10, // 10 grams/day
  },
  'UV-DHA-250MG': {
    skuCode: 'UV-DHA-250MG',
    internalName: 'Algal DHA 250 mg (Vegan)',
    displayName: 'DHA (Vegan)',
    subText: 'Supports cognitive function',
    costPerUnit: 1.4,
    competitionMRPPerUnit: 13.23,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-GREENS-BLEND': {
    skuCode: 'UV-GREENS-BLEND',
    internalName: 'Greens Superfood Blend',
    displayName: 'Greens Blend',
    subText: 'Supports overall vitality',
    costPerUnit: 860,
    competitionMRPPerUnit: 5995,
    costType: 'PER_KG',
    defaultDailyUnits: 5, // 5 grams/day
  },
  'UV-VITC-500MG': {
    skuCode: 'UV-VITC-500MG',
    internalName: 'Vitamin C 500 mg',
    displayName: 'Vitamin C',
    subText: 'Supports antioxidant defense',
    costPerUnit: 1.3,
    competitionMRPPerUnit: 4.58,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-IRON25_FOL200': {
    skuCode: 'UV-IRON25_FOL200',
    internalName: 'Iron Bisglycinate 25 mg + Folate 200 mcg',
    displayName: 'Iron + Folate',
    subText: 'Supports healthy iron levels',
    costPerUnit: 1,
    competitionMRPPerUnit: 5.13,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-CUR500_BOS300_HA120': {
    skuCode: 'UV-CUR500_BOS300_HA120',
    internalName: 'Curcumin C3 Complex + BioPerine + Boswellia + HA',
    displayName: 'Curcumin Blend',
    subText: 'Supports inflammation response',
    costPerUnit: 2.35,
    competitionMRPPerUnit: 16.65,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-PCOS-MI2000_DCI50_NAC600': {
    skuCode: 'UV-PCOS-MI2000_DCI50_NAC600',
    internalName: 'PCOS Support (Myo-Inositol + D-Chiro + NAC)',
    displayName: 'Inositol Blend',
    subText: 'Supports hormonal balance',
    costPerUnit: 900,
    competitionMRPPerUnit: 2575,
    costType: 'PER_KG',
    defaultDailyUnits: 4, // ~4 grams/day
  },
  'UV-PREB-FIBER': {
    skuCode: 'UV-PREB-FIBER',
    internalName: 'Prebiotic Fiber (Inulin / FOS)',
    displayName: 'Prebiotic Fiber',
    subText: 'Supports microbiome health',
    costPerUnit: 680,
    competitionMRPPerUnit: 1716,
    costType: 'PER_KG',
    defaultDailyUnits: 5, // 5 grams/day
  },
  'UV-THEANINE-200MG': {
    skuCode: 'UV-THEANINE-200MG',
    internalName: 'L-Theanine 200 mg',
    displayName: 'L-Theanine',
    subText: 'Supports mental relaxation',
    costPerUnit: 1.28,
    competitionMRPPerUnit: 5,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-CARNITINE-1000MG': {
    skuCode: 'UV-CARNITINE-1000MG',
    internalName: 'L-Carnitine standalone',
    displayName: 'L-Carnitine',
    subText: 'Supports fat metabolism',
    costPerUnit: 2.2,
    competitionMRPPerUnit: 11,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-WHEY-32G': {
    skuCode: 'UV-WHEY-32G',
    internalName: 'Whey Protein Isolate (32 g)',
    displayName: 'Whey Protein',
    subText: 'Supports muscle recovery',
    costPerUnit: 1900,
    competitionMRPPerUnit: 3300,
    costType: 'PER_KG',
    defaultDailyUnits: 32, // 32 grams/day
  },
  'UV-PLANTPRO-30G': {
    skuCode: 'UV-PLANTPRO-30G',
    internalName: 'Plant Protein (Pea + Rice 30 g)',
    displayName: 'Plant Protein',
    subText: 'Supports plant-based nutrition',
    costPerUnit: 760,
    competitionMRPPerUnit: 2467,
    costType: 'PER_KG',
    defaultDailyUnits: 30, // 30 grams/day
  },
  'UV-ELECTRO-AMINO': {
    skuCode: 'UV-ELECTRO-AMINO',
    internalName: 'Electrolytes + Aminos (Intra Workout)',
    displayName: 'Electrolytes + Aminos',
    subText: 'Supports hydration balance',
    costPerUnit: 3.4,
    competitionMRPPerUnit: 10,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-CREATINE-3G': {
    skuCode: 'UV-CREATINE-3G',
    internalName: 'Creatine 3 g',
    displayName: 'Creatine',
    subText: 'Supports muscle performance',
    costPerUnit: 2.55,
    competitionMRPPerUnit: 10.65,
    costType: 'PER_SACHET',
    defaultDailyUnits: 1,
  },
  'UV-BIOTIN-5000MCG': {
    skuCode: 'UV-BIOTIN-5000MCG',
    internalName: 'Biotin 5000 mcg',
    displayName: 'Biotin',
    subText: 'Supports hair strength and nail health',
    costPerUnit: 0.9,
    competitionMRPPerUnit: 5,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-D3K2-5000IU_100MCG': {
    skuCode: 'UV-D3K2-5000IU_100MCG',
    internalName: 'Vitamin D3 5000 IU + K2-7: 100 mcg',
    displayName: 'Vitamin D3 (High-Dose)',
    subText: 'High-potency correction for low Vitamin D',
    costPerUnit: 1.8,
    competitionMRPPerUnit: 11,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-DHA-EPA-ALGAL': {
    skuCode: 'UV-DHA-EPA-ALGAL',
    internalName: 'ALGAL - EPA 150 + DHA 250',
    displayName: 'Omega-3 (Plant-Based)',
    subText: '100% plant-sourced essential fatty acids',
    costPerUnit: 1.1,
    competitionMRPPerUnit: 26,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
  'UV-FOL-400MCG': {
    skuCode: 'UV-FOL-400MCG',
    internalName: 'Folate 400 mcg',
    displayName: 'Folate',
    subText: 'Active folate for cell repair and renewal',
    costPerUnit: 1,
    competitionMRPPerUnit: 7,
    costType: 'PER_TABLET',
    defaultDailyUnits: 1,
  },
};

/** Compute the monthly cost or MRP for a single SKU. */
function monthlyAmount(
  unitPrice: number,
  costType: CostType,
  dailyUnits: number,
): number {
  if (costType === 'PER_KG') {
    // unitPrice is per kg; dailyUnits is grams/day
    return (unitPrice / 1000) * dailyUnits * DAYS_PER_MONTH;
  }
  // PER_TABLET or PER_SACHET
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

/** Monthly unit count: tablets/sachets per month, or grams/month for PER_KG. */
export function monthlyQuantity(sku: SkuEntry, dailyUnits: number): number {
  return Math.round(dailyUnits * DAYS_PER_MONTH);
}

/** Kit-period unit count for a given number of protocol days (see stackKitQuantity). */
export function periodQuantity(sku: SkuEntry, dailyUnits: number, days: number): number {
  const d = Math.max(1, Math.round(days));
  return Math.round(dailyUnits * d);
}

/** COGS or CBV rupees for dailyUnits over `days` (not always 30). */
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
): number {
  const sku = SKU_MASTER[skuCode];
  if (!sku) return 0;
  return Math.round(periodAmount(sku.costPerUnit, sku.costType, dailyUnits, days));
}

export function periodCompetitionMRPWithDailyUnits(
  skuCode: string,
  dailyUnits: number,
  days: number,
): number {
  const sku = SKU_MASTER[skuCode];
  if (!sku) return 0;
  return Math.round(
    periodAmount(sku.competitionMRPPerUnit, sku.costType, dailyUnits, days),
  );
}

/** Monthly COGS for a SKU (our cost). */
export function monthlyCOGS(skuCode: string): number {
  const sku = SKU_MASTER[skuCode];
  if (!sku) return 0;
  return monthlyAmount(sku.costPerUnit, sku.costType, sku.defaultDailyUnits);
}

/** Monthly COGS with explicit daily units (from stack dosage). */
export function monthlyCOGSWithDailyUnits(skuCode: string, dailyUnits: number): number {
  const sku = SKU_MASTER[skuCode];
  if (!sku) return 0;
  return monthlyAmount(sku.costPerUnit, sku.costType, dailyUnits);
}

/** Monthly competition MRP for a SKU (what they'd pay buying separately). */
export function monthlyCompetitionMRP(skuCode: string): number {
  const sku = SKU_MASTER[skuCode];
  if (!sku) return 0;
  return monthlyAmount(
    sku.competitionMRPPerUnit,
    sku.costType,
    sku.defaultDailyUnits,
  );
}

/** Monthly CBV with explicit daily units (from stack dosage). */
export function monthlyCompetitionMRPWithDailyUnits(
  skuCode: string,
  dailyUnits: number,
): number {
  const sku = SKU_MASTER[skuCode];
  if (!sku) return 0;
  return monthlyAmount(sku.competitionMRPPerUnit, sku.costType, dailyUnits);
}

/** Unit label for qty column (tablet / sachet / g). */
export function skuQuantityUnit(sku: SkuEntry): string {
  if (sku.costType === 'PER_KG') return 'g';
  if (sku.costType === 'PER_SACHET') return 'sachet';
  return 'tablet';
}

/**
 * Try to find a SKU entry by fuzzy matching on name.
 * Used when the LLM returns a name that doesn't exactly match a SKU code.
 */
export function findSkuByName(name: string): SkuEntry | null {
  const lower = name.toLowerCase().trim();

  // Direct SKU code match
  if (SKU_MASTER[lower.toUpperCase()]) return SKU_MASTER[lower.toUpperCase()];

  // Try matching on display name or internal name
  for (const entry of Object.values(SKU_MASTER)) {
    if (entry.displayName.toLowerCase() === lower) return entry;
    if (entry.internalName.toLowerCase().includes(lower)) return entry;
    if (lower.includes(entry.displayName.toLowerCase())) return entry;
  }

  // Keyword matching for common supplement names
  const keywords: Record<string, string> = {
    'omega': 'UV-OMEGA3-E550_D350',
    'fish oil': 'UV-OMEGA3-E550_D350',
    'magnesium': 'UV-MG-BIS-200MG',
    'vitamin d': 'UV-D3K2-2000IU_50MCG',
    'd3': 'UV-D3K2-2000IU_50MCG',
    'zinc': 'UV-ZINC-20MG',
    'probiotic': 'UV-PRO-LR5_LP5_BL5_BS1',
    'ashwagandha': 'UV-ASHWA-600MG',
    'b12': 'UV-B12-1500MCG',
    'b-complex': 'UV-B12-1500MCG',
    'b complex': 'UV-B12-1500MCG',
    'iron': 'UV-IRON25_FOL200',
    'collagen': 'UV-COLL10G_C80_HA50',
    'curcumin': 'UV-CUR500_BOS300_HA120',
    'turmeric': 'UV-CUR500_BOS300_HA120',
    'nac': 'UV-NAC-600MG',
    'milk thistle': 'UV-MT-300MG',
    'liver': 'UV-LIVER-MT300_NAC600_Q10100',
    'sleep': 'UV-SLEEP-V300_P250_C150_H50',
    'theanine': 'UV-THEANINE-200MG',
    'vitamin c': 'UV-VITC-500MG',
    'dha': 'UV-DHA-250MG',
    'greens': 'UV-GREENS-BLEND',
    'prebiotic': 'UV-PREB-FIBER',
    'fiber': 'UV-PREB-FIBER',
    'inositol': 'UV-PCOS-MI2000_DCI50_NAC600',
    'pcos': 'UV-PCOS-MI2000_DCI50_NAC600',
    'carnitine': 'UV-CARNITINE-1000MG',
    'whey': 'UV-WHEY-32G',
    'plant protein': 'UV-PLANTPRO-30G',
    'electrolyte': 'UV-ELECTRO-AMINO',
    'creatine': 'UV-CREATINE-3G',
    'multivitamin': 'UV-MVM-MENS', // default to men's; caller can override
    'biotin': 'UV-BIOTIN-5000MCG',
    'hair': 'UV-BIOTIN-5000MCG',
    'nail': 'UV-BIOTIN-5000MCG',
    'folate': 'UV-FOL-400MCG',
    'folic': 'UV-FOL-400MCG',
    'algal': 'UV-DHA-EPA-ALGAL',
    'plant omega': 'UV-DHA-EPA-ALGAL',
    'vegan omega': 'UV-DHA-EPA-ALGAL',
    'd3 5000': 'UV-D3K2-5000IU_100MCG',
    'high dose d': 'UV-D3K2-5000IU_100MCG',
  };

  for (const [kw, code] of Object.entries(keywords)) {
    if (lower.includes(kw)) return SKU_MASTER[code];
  }

  return null;
}

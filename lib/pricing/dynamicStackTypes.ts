import type { SkuPricingLine } from './skuPricingTypes';

export interface DynamicStackItem {
  skuCode: string;
  name: string;
  category?: string;
  dosagePerDay?: string;
  dosage?: string;
  durationWeeks?: number;
  durationDays?: number;
  frequency?: string;
  timing?: string;
  timingSlot?: string;
  duration?: string;
  sachet_days?: number[];
  sachetDays?: number[];
}

export interface DynamicPricingResult {
  finalMRP: number;
  cogs: number;
  operationalCost: number;
  cbv: number;
  minPrice: number;
  maxPrice: number;
  internalPrice: number;
  marketPrice: number;
  candidatePrice: number;
  grossMargin: number;
  pricingLogic: 'internal' | 'market' | 'clamped_min' | 'clamped_max';
  constraintConflict: boolean;
  comparisonItems: Array<{ item: string; separatePrice: number }>;
  totalSeparatePrice: number;
  savingsPercent: number;
  skuPricingLines: SkuPricingLine[];
  warnings: string[];
  resetAdvantage: {
    eligible: boolean;
    month1Total: number;
    month2Estimated: number;
    month3Estimated: number;
    threeMonthTotal: number;
    blendedGM: number;
  } | null;
}

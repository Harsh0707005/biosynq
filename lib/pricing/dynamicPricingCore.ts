/**
 * v11 pricing engine — no Node/fs. Pass SKU registry from Excel (client or server).
 * Pricing variables come from the caller via the optional `config` parameter.
 * When omitted (e.g. client-side), BUILT_IN_FALLBACK (V12 rulebook values) is used.
 */

import {
  monthlyCOGS,
  monthlyCompetitionMRP,
  findSkuByName,
} from './skuMasterCore';
import type { SkuEntry } from './skuMasterTypes';
import { buildSkuPricingLines } from './skuPricingLines';
import type {
  DynamicPricingResult,
  DynamicStackItem,
} from './dynamicStackTypes';

export interface PricingConfig {
  SHIPPING_COST: number;
  PACKAGING_COST: number;
  GATEWAY_RATE: number;
  GST_RATE: number;
  CM_FLOOR: number;
  TARGET_CM: number;
  PREMIUM_MULTIPLIER: number;
  MAX_PRICE_RATIO: number;
  RESET_DEPOSIT: number;
  RESET_DISCOUNT: number;
}

/**
 * Built-in fallback — V12 rulebook values.
 * Used client-side (no server PDF loader) and when the PDF load fails.
 */
export const BUILT_IN_FALLBACK: PricingConfig = {
  SHIPPING_COST: 65,
  PACKAGING_COST: 335,
  GATEWAY_RATE: 0.02,
  GST_RATE: 0.05,
  CM_FLOOR: 0.65,
  TARGET_CM: 0.70,
  PREMIUM_MULTIPLIER: 1.03,
  MAX_PRICE_RATIO: 1.25,
  RESET_DEPOSIT: 1000,
  RESET_DISCOUNT: 0.12,
};

// Keep named exports for backward compatibility
export const RESET_DEPOSIT = BUILT_IN_FALLBACK.RESET_DEPOSIT;
export const RESET_DISCOUNT = BUILT_IN_FALLBACK.RESET_DISCOUNT;

function resolveStackItem(
  item: DynamicStackItem,
  registry: Record<string, SkuEntry>,
): { sku: SkuEntry; cogs: number; mrp: number } | null {
  const sku =
    registry[item.skuCode] ??
    findSkuByName(item.name ?? item.skuCode, registry);
  if (!sku) return null;
  return {
    sku,
    cogs: monthlyCOGS(sku.skuCode, registry),
    mrp: monthlyCompetitionMRP(sku.skuCode, registry),
  };
}

function roundToNearest10(value: number): number {
  return Math.round(value / 10) * 10;
}

function calcMinPrice(oc: number, cfg: PricingConfig): number {
  const denominator = (1 - cfg.CM_FLOOR) / (1 + cfg.GST_RATE) - cfg.GATEWAY_RATE;
  return oc / denominator;
}

function calcInternalPrice(oc: number, cfg: PricingConfig): number {
  const denominator = (1 - cfg.TARGET_CM) / (1 + cfg.GST_RATE) - cfg.GATEWAY_RATE;
  return oc / denominator;
}

export function calcGrossMargin(sellingPrice: number, oc: number, cfg: PricingConfig): number {
  const netRev = sellingPrice / (1 + cfg.GST_RATE);
  const gateway = cfg.GATEWAY_RATE * sellingPrice;
  const effectiveRev = netRev - gateway;
  if (netRev === 0) return 0;
  return ((effectiveRev - oc) / netRev) * 100;
}

export function calculateDynamicPricing(
  stack: DynamicStackItem[],
  registry: Record<string, SkuEntry>,
  config?: PricingConfig,
): DynamicPricingResult {
  const cfg = config ?? BUILT_IN_FALLBACK;
  const comparisonItems: Array<{ item: string; separatePrice: number }> = [];
  const warnings: string[] = [];
  let totalCOGS = 0;
  let totalCBV = 0;

  for (const item of stack) {
    const resolved = resolveStackItem(item, registry);
    if (!resolved) {
      warnings.push(`Unknown SKU: ${item.skuCode || item.name}`);
      continue;
    }
    comparisonItems.push({
      item: resolved.sku.displayName,
      separatePrice: Math.round(resolved.mrp),
    });
    totalCOGS += resolved.cogs;
    totalCBV += resolved.mrp;
  }

  const oc = totalCOGS + cfg.PACKAGING_COST + cfg.SHIPPING_COST;
  const minPrice = calcMinPrice(oc, cfg);
  const maxPrice = totalCBV * cfg.MAX_PRICE_RATIO;
  const internalPrice = calcInternalPrice(oc, cfg);
  const marketPrice = totalCBV * cfg.PREMIUM_MULTIPLIER;
  const candidatePrice = Math.max(internalPrice, marketPrice);

  let finalPrice: number;
  let pricingLogic: DynamicPricingResult['pricingLogic'];
  let constraintConflict = false;

  if (minPrice > maxPrice) {
    constraintConflict = true;
    finalPrice = minPrice;
    pricingLogic = 'clamped_min';
    warnings.push(
      'CONSTRAINT CONFLICT: Min_Price exceeds Max_Price. Using Min_Price to protect CM_FLOOR.',
    );
  } else if (candidatePrice < minPrice) {
    finalPrice = minPrice;
    pricingLogic = 'clamped_min';
  } else if (candidatePrice > maxPrice) {
    finalPrice = maxPrice;
    pricingLogic = 'clamped_max';
  } else {
    finalPrice = candidatePrice;
    pricingLogic = candidatePrice === internalPrice ? 'internal' : 'market';
  }

  finalPrice = roundToNearest10(finalPrice);
  const skuPricingLines = buildSkuPricingLines(stack, finalPrice, registry);
  const grossMargin = calcGrossMargin(finalPrice, oc, cfg);
  const totalSeparatePrice = comparisonItems.reduce((s, c) => s + c.separatePrice, 0);
  const savingsPercent =
    totalSeparatePrice > 0
      ? Math.round(((totalSeparatePrice - finalPrice) / totalSeparatePrice) * 100)
      : 0;

  let resetAdvantage: DynamicPricingResult['resetAdvantage'] = null;
  const blendedGM = grossMargin - 1.5;
  if (blendedGM >= cfg.CM_FLOOR * 100) {
    const month1Total = finalPrice + cfg.RESET_DEPOSIT;
    const month2Est = roundToNearest10(finalPrice * (1 - cfg.RESET_DISCOUNT));
    const month3Est = roundToNearest10(finalPrice * (1 - cfg.RESET_DISCOUNT) - cfg.RESET_DEPOSIT);
    resetAdvantage = {
      eligible: true,
      month1Total,
      month2Estimated: month2Est,
      month3Estimated: Math.max(0, month3Est),
      threeMonthTotal: month1Total + month2Est + Math.max(0, month3Est),
      blendedGM: Math.round(blendedGM * 100) / 100,
    };
  }

  return {
    finalMRP: finalPrice,
    cogs: Math.round(totalCOGS * 100) / 100,
    operationalCost: Math.round(oc * 100) / 100,
    cbv: Math.round(totalCBV),
    minPrice: roundToNearest10(minPrice),
    maxPrice: roundToNearest10(maxPrice),
    internalPrice: roundToNearest10(internalPrice),
    marketPrice: roundToNearest10(marketPrice),
    candidatePrice: roundToNearest10(candidatePrice),
    grossMargin: Math.round(grossMargin * 100) / 100,
    pricingLogic,
    constraintConflict,
    comparisonItems,
    totalSeparatePrice,
    savingsPercent,
    skuPricingLines,
    warnings,
    resetAdvantage,
  };
}

export function mergeLlmPricingWithDynamicBreakdown(
  stack: { mandatory: unknown[]; optional: unknown[] },
  llmPricing: Record<string, unknown> | null,
  registry: Record<string, SkuEntry>,
  config?: PricingConfig,
): Record<string, unknown> {
  const cfg = config ?? BUILT_IN_FALLBACK;
  const items = [...(stack.mandatory ?? []), ...(stack.optional ?? [])] as DynamicStackItem[];
  if (items.length === 0) {
    return { ...(llmPricing ?? {}) };
  }
  const dyn = calculateDynamicPricing(items, registry, cfg);
  // Also compute mandatory-only price with the same config so callers can use it
  // without re-running the engine with a potentially different config.
  const mandatoryItems = (stack.mandatory ?? []) as DynamicStackItem[];
  const dynMandatory = mandatoryItems.length > 0
    ? calculateDynamicPricing(mandatoryItems, registry, cfg)
    : null;
  const p = llmPricing ?? {};
  return {
    ...p,
    cogs: dyn.cogs,
    operationalCost: dyn.operationalCost,
    cbv: dyn.cbv,
    minPrice: dyn.minPrice,
    maxPrice: dyn.maxPrice,
    internalPrice: dyn.internalPrice,
    marketPrice: dyn.marketPrice,
    candidatePrice: dyn.candidatePrice,
    grossMargin: dyn.grossMargin,
    constraintConflict: dyn.constraintConflict,
    pricingLogic: dyn.pricingLogic,
    comparisonItems: dyn.comparisonItems,
    totalSeparatePrice: dyn.totalSeparatePrice,
    savingsPercent: dyn.savingsPercent,
    skuPricingLines: dyn.skuPricingLines,
    resetAdvantage: dyn.resetAdvantage,
    warnings: dyn.warnings,
    finalMRP: dyn.finalMRP,
    price: dyn.finalMRP,
    // Source-of-truth prices stored alongside the config used so runtime surfaces
    // can read directly without recalculating with a potentially different config.
    mandatoryMRP: dynMandatory?.finalMRP ?? dyn.finalMRP,
    pricingConfig: cfg,
  };
}

/**
 * v11 pricing engine — no Node/fs. Pass SKU registry from Excel (client or server).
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

const SHIPPING_COST = 70;
const PACKAGING_COST = 85;
const CM_FLOOR = 0.62;
const TARGET_CM = 0.68;
const PREMIUM_MULTIPLIER = 1.06;
const MAX_PRICE_RATIO = 1.25;
const GATEWAY_RATE = 0.02;
const GST_RATE = 0.18;

export const RESET_DEPOSIT = 1000;
export const RESET_DISCOUNT = 0.12;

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

function calcMinPrice(oc: number): number {
  const denominator = (1 - CM_FLOOR) / (1 + GST_RATE) - GATEWAY_RATE;
  return oc / denominator;
}

function calcInternalPrice(oc: number): number {
  const denominator = (1 - TARGET_CM) / (1 + GST_RATE) - GATEWAY_RATE;
  return oc / denominator;
}

function calcGrossMargin(sellingPrice: number, oc: number): number {
  const netRev = sellingPrice / (1 + GST_RATE);
  const gateway = GATEWAY_RATE * sellingPrice;
  const effectiveRev = netRev - gateway;
  if (netRev === 0) return 0;
  return ((effectiveRev - oc) / netRev) * 100;
}

export function calculateDynamicPricing(
  stack: DynamicStackItem[],
  registry: Record<string, SkuEntry>,
): DynamicPricingResult {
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

  const oc = totalCOGS + PACKAGING_COST + SHIPPING_COST;
  const minPrice = calcMinPrice(oc);
  const maxPrice = totalCBV * MAX_PRICE_RATIO;
  const internalPrice = calcInternalPrice(oc);
  const marketPrice = totalCBV * PREMIUM_MULTIPLIER;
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
  const grossMargin = calcGrossMargin(finalPrice, oc);
  const totalSeparatePrice = comparisonItems.reduce((s, c) => s + c.separatePrice, 0);
  const savingsPercent =
    totalSeparatePrice > 0
      ? Math.round(((totalSeparatePrice - finalPrice) / totalSeparatePrice) * 100)
      : 0;

  let resetAdvantage: DynamicPricingResult['resetAdvantage'] = null;
  const blendedGM = grossMargin - 1.5;
  if (blendedGM >= CM_FLOOR * 100) {
    const month1Total = finalPrice + RESET_DEPOSIT;
    const month2Est = roundToNearest10(finalPrice * (1 - RESET_DISCOUNT));
    const month3Est = roundToNearest10(finalPrice * (1 - RESET_DISCOUNT) - RESET_DEPOSIT);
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
): Record<string, unknown> {
  const items = [...(stack.mandatory ?? []), ...(stack.optional ?? [])] as DynamicStackItem[];
  if (items.length === 0) {
    return { ...(llmPricing ?? {}) };
  }
  const dyn = calculateDynamicPricing(items, registry);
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
  };
}

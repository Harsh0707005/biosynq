/**
 * Dynamic Pricing Engine — UVERAA PRICING RULEBOOK v11.0
 *
 * Replaces tier-based pricing with per-user formula-driven calculation.
 * No pricing tiers — dynamic per-user calculation.
 *
 * 8-Step Pricing Calculation:
 * Step 1: OC = COGS + PACKAGING_COST + SHIPPING_COST
 * Step 2: Min_Price_MRP = OC / [(1 - CM_FLOOR) / (1 + GST_RATE) - GATEWAY_RATE]
 * Step 3: Max_Price_MRP = CBV × MAX_PRICE_RATIO
 * Step 4: Internal_Price_MRP = OC / [(1 - TARGET_CM) / (1 + GST_RATE) - GATEWAY_RATE]
 * Step 5: Market_Price_MRP = CBV × PREMIUM_MULTIPLIER
 * Step 6: Candidate_Price = MAX(Internal_Price, Market_Price)
 * Step 7: Clamp to [Min, Max], resolve conflicts (OPTION A: CM_FLOOR priority)
 * Step 8: Round to nearest Rs.10
 */

import {
  monthlyCOGS,
  monthlyCompetitionMRP,
  findSkuByName,
  type SkuEntry,
} from './skuMaster';
import { getSkuMaster } from './skuMasterLoader';
import { buildSkuPricingLines, type SkuPricingLine } from './skuPricingLines';

// ── Section 3A: Operational Cost Variables ──
const SHIPPING_COST = 70;
const PACKAGING_COST = 85;

// ── Section 3B: Margin & Pricing Variables ──
const CM_FLOOR = 0.62;
const TARGET_CM = 0.68;
const PREMIUM_MULTIPLIER = 1.06;

// ── Section 3C: Market & Constraint Variables ──
const MAX_PRICE_RATIO = 1.25;
const GATEWAY_RATE = 0.02;
const GST_RATE = 0.18;

// ── Section 11: Reset Advantage (3-Month Subscription) ──
export const RESET_DEPOSIT = 1000;
export const RESET_DISCOUNT = 0.12;

export interface DynamicStackItem {
  skuCode: string;
  name: string;
  category?: string;
  dosagePerDay?: string;
  durationWeeks?: number;
}

export interface DynamicPricingResult {
  // Core pricing
  finalMRP: number;
  cogs: number;
  operationalCost: number;
  cbv: number;

  // Calculated prices
  minPrice: number;     // CM_FLOOR floor
  maxPrice: number;     // 25% ceiling
  internalPrice: number; // TARGET_CM price
  marketPrice: number;  // PREMIUM_MULTIPLIER price
  candidatePrice: number;

  // Final metrics
  grossMargin: number;  // percentage
  pricingLogic: 'internal' | 'market' | 'clamped_min' | 'clamped_max';
  constraintConflict: boolean;

  // Comparison
  comparisonItems: Array<{ item: string; separatePrice: number }>;
  totalSeparatePrice: number;
  savingsPercent: number;

  /** Per-SKU internal pricing grid (SKU Master + stack; not LLM). */
  skuPricingLines: SkuPricingLine[];

  // Reset Advantage (3-month subscription)
  resetAdvantage: {
    eligible: boolean;
    month1Total: number;
    month2Estimated: number;
    month3Estimated: number;
    threeMonthTotal: number;
    blendedGM: number;
  } | null;

  // Warnings
  warnings: string[];
}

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

/**
 * Min_Price_MRP = OC / [(1 - CM_FLOOR) / (1 + GST_RATE) - GATEWAY_RATE]
 * Simplified (CM_FLOOR=62%, GST=18%, GATEWAY=2%): OC × 3.23
 */
function calcMinPrice(oc: number): number {
  const denominator = (1 - CM_FLOOR) / (1 + GST_RATE) - GATEWAY_RATE;
  return oc / denominator;
}

/**
 * Internal_Price_MRP = OC / [(1 - TARGET_CM) / (1 + GST_RATE) - GATEWAY_RATE]
 * Simplified (TARGET_CM=68%, GST=18%, GATEWAY=2%): OC × 3.97
 */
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
  registry?: Record<string, SkuEntry>,
): DynamicPricingResult {
  const master = registry ?? getSkuMaster();
  const comparisonItems: Array<{ item: string; separatePrice: number }> = [];
  const warnings: string[] = [];
  let totalCOGS = 0;
  let totalCBV = 0;

  for (const item of stack) {
    const resolved = resolveStackItem(item, master);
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

  // Step 1: Operational Cost
  const oc = totalCOGS + PACKAGING_COST + SHIPPING_COST;

  // Step 2: Min Price (CM_FLOOR floor)
  const minPrice = calcMinPrice(oc);

  // Step 3: Max Price (market ceiling)
  const maxPrice = totalCBV * MAX_PRICE_RATIO;

  // Step 4: Internal Price (TARGET_CM)
  const internalPrice = calcInternalPrice(oc);

  // Step 5: Market Price
  const marketPrice = totalCBV * PREMIUM_MULTIPLIER;

  // Step 6: Candidate Price
  const candidatePrice = Math.max(internalPrice, marketPrice);

  // Step 7: Constraint resolution (OPTION A: CM_FLOOR priority)
  let finalPrice: number;
  let pricingLogic: 'internal' | 'market' | 'clamped_min' | 'clamped_max';
  let constraintConflict = false;

  if (minPrice > maxPrice) {
    // Constraint conflict: use Min_Price (OPTION A — margin priority)
    constraintConflict = true;
    finalPrice = minPrice;
    pricingLogic = 'clamped_min';
    warnings.push(
      'CONSTRAINT CONFLICT: Min_Price exceeds Max_Price. Using Min_Price to protect CM_FLOOR. Recommendation: Doctor to reduce stack complexity.',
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

  // Step 8: Round to nearest Rs.10
  finalPrice = roundToNearest10(finalPrice);

  const skuPricingLines = buildSkuPricingLines(stack, finalPrice, master);

  const grossMargin = calcGrossMargin(finalPrice, oc);

  const totalSeparatePrice = comparisonItems.reduce((s, c) => s + c.separatePrice, 0);
  const savingsPercent = totalSeparatePrice > 0
    ? Math.round(((totalSeparatePrice - finalPrice) / totalSeparatePrice) * 100)
    : 0;

  // Reset Advantage calculation
  let resetAdvantage: DynamicPricingResult['resetAdvantage'] = null;
  const blendedGM = grossMargin - 1.5; // Engine approximation per v11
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

/**
 * Merge stack-engine / LLM pricing metadata with the deterministic 8-step engine output
 * so admin PDF (`IPDDocumentView` sec 10) always has cogs, operationalCost, minPrice, etc.
 * OpenAI stack JSON uses cogsMonthly/price; the UI expects DynamicPricingResult field names.
 */
export function mergeLlmPricingWithDynamicBreakdown(
  stack: { mandatory: unknown[]; optional: unknown[] },
  llmPricing: Record<string, unknown> | null,
  registry?: Record<string, SkuEntry>,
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

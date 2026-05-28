/**
 * Deterministic pricing engine — implements UVERAA PRICING RULE BOOK V10.
 *
 * Used as a local fallback when the LLM-based stack & pricing engine
 * hasn't been executed or returned null.
 */

import {
  monthlyCOGS,
  monthlyCompetitionMRP,
  findSkuByName,
} from './skuMasterCore';
import type { SkuEntry } from './skuMasterTypes';
import { getSkuMaster } from './skuMasterLoader';

// ── Section 3: Variable Control Panel ────────────────────────────────
const SHIPPING_COST = 120;
const PACKAGING_COST = 110;
const GATEWAY_RATE = 0.02; // 2 %
const GST_RATE = 0.18; // 18 %
const TARGET_CM = 0.64;
const CM_FLOOR = 0.58;
const ENRICHMENT_CM_FLOOR = 0.65;
const ENRICHMENT_TRIGGER_MARGIN = 0.72;
const PREMIUM_MULTIPLIER = 1.12;

// Section 3-B: Tier prices (₹)
export const TIER_PRICES: Record<string, number> = {
  Baseline: 1999,
  Priority: 2499,
  Complex: 2999,
  Critical: 3499,
};

const TIER_ORDER = ['Baseline', 'Priority', 'Complex', 'Critical'] as const;
export type Tier = (typeof TIER_ORDER)[number];

// ── Margin helpers (Section 5) ──────────────────────────────────────
function operationalCost(cogs: number): number {
  return cogs + PACKAGING_COST + SHIPPING_COST;
}

function netRevenue(sellingPrice: number): number {
  return sellingPrice / (1 + GST_RATE);
}

function gatewayCost(sellingPrice: number): number {
  return GATEWAY_RATE * sellingPrice;
}

function effectiveRevenue(sellingPrice: number): number {
  return netRevenue(sellingPrice) - gatewayCost(sellingPrice);
}

function contributionMarginPercent(
  sellingPrice: number,
  cogs: number,
): number {
  const nr = netRevenue(sellingPrice);
  if (nr === 0) return 0;
  const er = effectiveRevenue(sellingPrice);
  const oc = operationalCost(cogs);
  return (er - oc) / nr;
}

// ── Tier logic (Section 7) ──────────────────────────────────────────

/** Step 1 — lowest tier where CM% >= CM_FLOOR. */
function baseTier(cogs: number): Tier {
  for (const tier of TIER_ORDER) {
    const cm = contributionMarginPercent(TIER_PRICES[tier], cogs);
    if (cm >= CM_FLOOR) return tier;
  }
  // If even Critical can't meet CM_FLOOR, cap at Critical
  return 'Critical';
}

function tierIndex(tier: Tier): number {
  return TIER_ORDER.indexOf(tier);
}

function elevateTier(tier: Tier): Tier {
  const idx = tierIndex(tier);
  return idx < TIER_ORDER.length - 1 ? TIER_ORDER[idx + 1] : tier;
}

// ── Public interface ────────────────────────────────────────────────

export interface StackItem {
  skuCode: string;
  name: string;
  category?: string;
  dosagePerDay?: string;
  durationWeeks?: number;
  reason?: string;
}

export interface ComparisonItem {
  item: string;
  separatePrice: number; // monthly competition MRP (₹)
  isFixedService?: boolean;
}

export interface PricingResult {
  price: number;
  tier: Tier;
  baseTier: Tier;
  cogsMonthly: number;
  cbv: number; // Competition Basket Value
  cmPercent: number;
  elevationType: 'severity' | 'premium' | 'none';
  comparisonItems: ComparisonItem[];
  totalSeparatePrice: number;
  savingsPercent: number;
}

// Fixed service items always included in comparison
const FIXED_SERVICES: ComparisonItem[] = [
  { item: 'Blood Marker Testing', separatePrice: 1299, isFixedService: true },
  {
    item: 'Nutritionist Assessment & Support',
    separatePrice: 2000,
    isFixedService: true,
  },
];

/**
 * Resolve a stack item (from LLM output) to a known SKU entry.
 * Tries skuCode first, then falls back to fuzzy name matching.
 */
function resolveStackItem(
  item: StackItem,
  registry: Record<string, SkuEntry>,
): { sku: SkuEntry; monthlyCogs: number; monthlyMRP: number } | null {
  let sku: SkuEntry | null = registry[item.skuCode] ?? null;
  if (!sku) sku = findSkuByName(item.name ?? item.skuCode, registry);
  if (!sku) return null;
  return {
    sku,
    monthlyCogs: monthlyCOGS(sku.skuCode, registry),
    monthlyMRP: monthlyCompetitionMRP(sku.skuCode, registry),
  };
}

/**
 * Given a stack of supplements, compute the full pricing breakdown
 * per PRICING RULE BOOK V10.
 */
export function calculatePricing(
  stack: StackItem[],
  options?: { hasSeverityTrigger?: boolean },
): PricingResult {
  const registry = getSkuMaster();
  const comparisonItems: ComparisonItem[] = [...FIXED_SERVICES];
  let totalCOGS = 0;
  let totalCBV = 0;

  for (const item of stack) {
    const resolved = resolveStackItem(item, registry);
    if (!resolved) continue;

    comparisonItems.push({
      item: resolved.sku.displayName,
      separatePrice: Math.round(resolved.monthlyMRP),
    });

    totalCOGS += resolved.monthlyCogs;
    totalCBV += resolved.monthlyMRP;
  }

  // Step 1 — Base Tier (COGS Tier)
  const base = baseTier(totalCOGS);
  let finalTier: Tier = base;
  let elevationType: 'severity' | 'premium' | 'none' = 'none';

  // Step 2 — Severity elevation (if triggered)
  if (options?.hasSeverityTrigger) {
    finalTier = elevateTier(base);
    elevationType = 'severity';
  }

  // Step 3 — Premium positioning (only if no severity)
  if (elevationType === 'none') {
    const minPremiumPrice = totalCBV * PREMIUM_MULTIPLIER;
    if (minPremiumPrice > TIER_PRICES[base]) {
      finalTier = elevateTier(base);
      elevationType = 'premium';
    }
  }

  const price = TIER_PRICES[finalTier];
  const cmPercent = contributionMarginPercent(price, totalCOGS);

  // Total "buying separately" value = CBV + fixed services
  const totalSeparatePrice =
    comparisonItems.reduce((sum, ci) => sum + ci.separatePrice, 0);

  const savingsPercent =
    totalSeparatePrice > 0
      ? Math.round(((totalSeparatePrice - price) / totalSeparatePrice) * 100)
      : 0;

  return {
    price,
    tier: finalTier,
    baseTier: base,
    cogsMonthly: Math.round(totalCOGS * 100) / 100,
    cbv: Math.round(totalCBV),
    cmPercent: Math.round(cmPercent * 10000) / 100, // e.g. 64.23
    elevationType,
    comparisonItems,
    totalSeparatePrice,
    savingsPercent,
  };
}

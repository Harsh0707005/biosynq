import { findSkuByName } from '@/lib/pricing/skuMasterServer';
import { calculateDynamicPricing, type DynamicStackItem } from '@/lib/pricing/dynamicPricing';
import { enrichStack } from '@/lib/stack-generation/enrichStackSkuServer';
import { normalizeStackSkuDuration } from '@/lib/stack-generation/stackDuration';
import type { StackAndPricingResult, StackSku } from '@/lib/stack-generation/llmStackAndPricing';

type NutrientRec = { name: string; priority: string; reason: string; dosage?: string };

/**
 * Build a minimal stack from stored recommendedNutrients when the LLM stack engine fails.
 * Maps nutrient names to SKU master entries via fuzzy match.
 */
export function buildFallbackStackFromNutrients(
  recommendedNutrients: NutrientRec[],
): StackAndPricingResult | null {
  if (!recommendedNutrients.length) return null;

  const mandatory: StackSku[] = [];
  const optional: StackSku[] = [];

  for (const n of recommendedNutrients) {
    const sku = findSkuByName(n.name);
    if (!sku) continue;

    const item: StackSku = {
      skuCode: sku.skuCode,
      name: sku.displayName,
      category: 'foundation',
      dosagePerDay: n.dosage ?? '1/day',
      durationWeeks: 4,
      reason: n.reason || `Recommended for ${n.name}`,
    };

    const p = (n.priority ?? '').toLowerCase();
    if (p === 'optional' || p === 'low') {
      optional.push({ ...item, userSelectable: true });
    } else {
      mandatory.push(item);
    }
  }

  if (mandatory.length === 0 && optional.length === 0) return null;

  const allSkus: DynamicStackItem[] = [...mandatory, ...optional].map((s) => ({
    skuCode: s.skuCode,
    name: s.name,
    category: s.category,
    dosagePerDay: s.dosagePerDay,
    durationWeeks: s.durationWeeks,
  }));

  const dyn = calculateDynamicPricing(allSkus);

  return {
    stack: enrichStack({
      mandatory: mandatory.map(normalizeStackSkuDuration),
      optional: optional.map(normalizeStackSkuDuration),
    }) as StackAndPricingResult['stack'],
    pricing: {
      cogsMonthly: dyn.cogs,
      cbv: dyn.cbv,
      baseTier: 'Baseline',
      finalTier: 'Baseline',
      elevationType: 'none',
      price: dyn.finalMRP,
      cmPercent: dyn.grossMargin,
      compressionApplied: dyn.constraintConflict,
      enrichmentApplied: false,
    },
    diet: {
      proteinTargetGramsPerDay: 80,
      fiberTargetGramsPerDay: 25,
      keyDirectives: ['Follow your personalised supplement protocol consistently.'],
    },
  };
}

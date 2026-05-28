import {
  mergeLlmPricingWithDynamicBreakdown,
  type DynamicStackItem,
} from './dynamicPricing';
import { ensureSkuMasterLoaded } from './skuMasterServer';
import type { SkuEntry } from './skuMasterTypes';

export type StackInput = {
  mandatory: unknown[];
  optional: unknown[];
};

export function stackToDynamicItems(stack: StackInput): DynamicStackItem[] {
  return [...(stack.mandatory ?? []), ...(stack.optional ?? [])]
    .map((raw): DynamicStackItem | null => {
      if (!raw || typeof raw !== 'object') return null;
      const o = raw as Record<string, unknown>;
      const skuCode = String(o.skuCode ?? o.sku ?? '').trim();
      const name = String(o.name ?? o.displayName ?? '').trim();
      if (!skuCode && !name) return null;
      return {
        skuCode: skuCode || name,
        name: name || skuCode,
        category: typeof o.category === 'string' ? o.category : undefined,
        dosagePerDay:
          typeof o.dosagePerDay === 'string'
            ? o.dosagePerDay
            : typeof o.dosage === 'string'
              ? o.dosage
              : undefined,
        durationWeeks:
          typeof o.durationWeeks === 'number'
            ? o.durationWeeks
            : Number(o.durationWeeks) > 0
              ? Number(o.durationWeeks)
              : undefined,
      };
    })
    .filter((item): item is DynamicStackItem => item != null);
}

export function stackHasSkus(stack: StackInput | null | undefined): boolean {
  if (!stack) return false;
  return stackToDynamicItems(stack).length > 0;
}

/**
 * Kit pricing from Excel SKU master + v11 engine (ignores LLM dollar amounts).
 */
export async function resolveStackPricingFromExcel(
  stack: StackInput | null | undefined,
  storedPricing?: Record<string, unknown> | null,
): Promise<Record<string, unknown> | null> {
  if (!stack || !stackHasSkus(stack)) {
    return storedPricing ?? null;
  }
  const master = await ensureSkuMasterLoaded();
  return mergeLlmPricingWithDynamicBreakdown(stack, storedPricing ?? null, master);
}

export function resolveStackPricingSync(
  stack: StackInput,
  storedPricing: Record<string, unknown> | null | undefined,
  master: Record<string, SkuEntry>,
): Record<string, unknown> {
  return mergeLlmPricingWithDynamicBreakdown(stack, storedPricing ?? null, master);
}

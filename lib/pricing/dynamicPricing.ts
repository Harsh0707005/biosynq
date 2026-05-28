/**
 * Server entry for dynamic pricing — loads Excel registry when omitted.
 * Client components: import from `./dynamicPricingCore` and pass registry.
 */

import { getSkuMaster } from './skuMasterLoader';
import type { SkuEntry } from './skuMasterTypes';
import {
  calculateDynamicPricing as calculateDynamicPricingCore,
  mergeLlmPricingWithDynamicBreakdown as mergeLlmPricingWithDynamicBreakdownCore,
  RESET_DEPOSIT,
  RESET_DISCOUNT,
} from './dynamicPricingCore';

export type { DynamicStackItem, DynamicPricingResult } from './dynamicStackTypes';
export { RESET_DEPOSIT, RESET_DISCOUNT };

export function calculateDynamicPricing(
  stack: Parameters<typeof calculateDynamicPricingCore>[0],
  registry?: Record<string, SkuEntry>,
) {
  return calculateDynamicPricingCore(stack, registry ?? getSkuMaster());
}

export function mergeLlmPricingWithDynamicBreakdown(
  stack: Parameters<typeof mergeLlmPricingWithDynamicBreakdownCore>[0],
  llmPricing: Record<string, unknown> | null,
  registry?: Record<string, SkuEntry>,
) {
  return mergeLlmPricingWithDynamicBreakdownCore(
    stack,
    llmPricing,
    registry ?? getSkuMaster(),
  );
}

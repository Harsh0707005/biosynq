/**
 * Server entry for dynamic pricing.
 * Loads pricing variables from the latest PRICING_RULEBOOK file in OpenAI (file ID from DB, cached 24h).
 * Falls back to V12 hard-coded values if no file is found or LLM fails.
 * Client components: import from `./dynamicPricingCore` and pass registry + config.
 */

import { getSkuMaster } from './skuMasterLoader';
import type { SkuEntry } from './skuMasterTypes';
import {
  calculateDynamicPricing as calculateDynamicPricingCore,
  mergeLlmPricingWithDynamicBreakdown as mergeLlmPricingWithDynamicBreakdownCore,
  RESET_DEPOSIT,
  RESET_DISCOUNT,
} from './dynamicPricingCore';
import { FALLBACK_CONFIG } from './pricingConfig';

export type { DynamicStackItem, DynamicPricingResult } from './dynamicStackTypes';
export { RESET_DEPOSIT, RESET_DISCOUNT };

export function calculateDynamicPricing(
  stack: Parameters<typeof calculateDynamicPricingCore>[0],
  registry?: Record<string, SkuEntry>,
  config?: Parameters<typeof calculateDynamicPricingCore>[2],
) {
  return calculateDynamicPricingCore(
    stack,
    registry ?? getSkuMaster(),
    config ?? FALLBACK_CONFIG,
  );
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
    FALLBACK_CONFIG,
  );
}

/**
 * Server-only enrich helpers — loads SKU master from Excel via fs.
 * API routes and background jobs should import from here, not enrichStackSku.
 */

import { getSkuMaster } from '@/lib/pricing/skuMasterServer';
import {
    enrichStack as enrichStackCore,
    enrichStackItem as enrichStackItemCore,
    type EnrichedStackItem,
    type StackWithItems,
} from '@/lib/stack-generation/enrichStackSku';

export type { EnrichedStackItem, StackWithItems } from '@/lib/stack-generation/enrichStackSku';

export function enrichStackItem(raw: unknown): EnrichedStackItem {
    return enrichStackItemCore(raw, getSkuMaster());
}

export function enrichStack(stack: StackWithItems): {
    mandatory: EnrichedStackItem[];
    optional: EnrichedStackItem[];
} {
    return enrichStackCore(stack, getSkuMaster());
}

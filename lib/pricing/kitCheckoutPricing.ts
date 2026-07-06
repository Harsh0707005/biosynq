/**
 * Single source of truth for "core + selected add-ons" checkout math.
 *
 * Anchor is the IPD's stored `finalMRP` (the whole-stack margin-clamped price computed
 * once at generation time — see dynamicPricingCore.ts). Core price is derived by
 * subtracting every optional item's flat add-on price from that anchor, so:
 *
 *   no promo + every optional selected  →  preDiscountTotal === finalMRP
 *   deselecting an optional             →  subtracts that item's flat add-on price
 *
 * This replaces re-deriving a "mandatory-only" price with its own margin-clamp run
 * (a different formula over a different-sized basket), which drifted from finalMRP.
 */
import { calculateDynamicPricing } from './dynamicPricing';
import type { DynamicStackItem } from './dynamicStackTypes';
import type { SkuEntry } from './skuMasterTypes';
import type { SkuPricingLine } from './skuPricingTypes';
import { buildSkuPricingLinesFromStack, OPTIONAL_ADDON_MULTIPLIER } from './skuPricingLines';

export interface KitCheckoutTotals {
    /** Whole-stack anchor price (IPD-stored finalMRP, or a recalculated fallback for old IPDs). */
    finalMRP: number;
    /** finalMRP minus every optional item's flat add-on price. */
    corePrice: number;
    /** Sum of every optional item's flat add-on price (uveraaAmount × multiplier). */
    totalOptionalAddon: number;
    /** Sum of the flat add-on price for only the selected optional SKUs. */
    selectedOptionalAddon: number;
    /** corePrice + selectedOptionalAddon — equals finalMRP when every optional is selected. */
    preDiscountTotal: number;
    /** Per-SKU pricing lines (mandatory + optional) for retail/comparison display. */
    lines: SkuPricingLine[];
}

export function computeKitCheckoutTotals(
    mandatory: DynamicStackItem[],
    optional: DynamicStackItem[],
    selectedOptionalSkuCodes: string[],
    skuMaster: Record<string, SkuEntry>,
    storedFinalMRP: number | null | undefined,
    storedConfig?: Parameters<typeof calculateDynamicPricing>[2],
): KitCheckoutTotals {
    const finalMRP =
        typeof storedFinalMRP === 'number' && storedFinalMRP > 0
            ? storedFinalMRP
            : calculateDynamicPricing([...mandatory, ...optional], skuMaster, storedConfig).finalMRP;

    const lines = buildSkuPricingLinesFromStack(mandatory, optional, null, skuMaster);
    const optionalLineByCode = new Map(
        lines.filter((l) => l.tier === 'optional').map((l) => [l.skuId, l]),
    );

    let totalOptionalAddon = 0;
    let selectedOptionalAddon = 0;
    for (const item of optional) {
        const code = String(item.skuCode || '');
        const line = optionalLineByCode.get(code);
        if (!line) continue;
        const addon = line.uveraaAmount * OPTIONAL_ADDON_MULTIPLIER;
        totalOptionalAddon += addon;
        if (selectedOptionalSkuCodes.includes(code)) {
            selectedOptionalAddon += addon;
        }
    }

    const corePrice = finalMRP - totalOptionalAddon;
    const preDiscountTotal = corePrice + selectedOptionalAddon;

    return { finalMRP, corePrice, totalOptionalAddon, selectedOptionalAddon, preDiscountTotal, lines };
}

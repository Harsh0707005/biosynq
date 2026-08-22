/**
 * Admin removal of mandatory SKUs — price reduction mirrors user checkout deselect:
 * subtract flatUveraaAddonPrice(uveraaAmount) per removed SKU from the IPD's stored finalMRP.
 */
import { buildSkuPricingLinesFromStack, flatUveraaAddonPrice } from './skuPricingLines';
import type { SkuEntry } from './skuMasterTypes';
import type { SkuPricingLine } from './skuPricingTypes';

export type MandatoryRemovalPricingResult = {
    removedSkuCodes: string[];
    removedLines: SkuPricingLine[];
    reduction: number;
    previousFinalMRP: number;
    newFinalMRP: number;
};

function normalizeSkuCodes(codes: string[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of codes) {
        const code = String(raw ?? '').trim();
        if (!code) continue;
        const key = code.toUpperCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(code);
    }
    return out;
}

export function computeMandatoryRemovalPriceReduction(
    mandatory: unknown[],
    optional: unknown[],
    skuCodesToRemove: string[],
    skuMaster: Record<string, SkuEntry>,
    storedFinalMRP: number | null | undefined,
): MandatoryRemovalPricingResult {
    const codes = normalizeSkuCodes(skuCodesToRemove);
    const removeKeys = new Set(codes.map((c) => c.toUpperCase()));

    const previousFinalMRP =
        typeof storedFinalMRP === 'number' && Number.isFinite(storedFinalMRP) && storedFinalMRP > 0
            ? storedFinalMRP
            : 0;

    const lines = buildSkuPricingLinesFromStack(mandatory, optional, previousFinalMRP || null, skuMaster);
    const removedLines = lines.filter(
        (l) => l.tier === 'mandatory' && removeKeys.has(String(l.skuId).toUpperCase()),
    );

    // Also credit SKUs present in the stack but missing from pricing lines (unknown master).
    const linedKeys = new Set(removedLines.map((l) => l.skuId.toUpperCase()));
    const matchedCodes = codes.filter((c) => {
        const key = c.toUpperCase();
        if (linedKeys.has(key)) return true;
        return mandatory.some((raw) => {
            if (!raw || typeof raw !== 'object') return false;
            const o = raw as Record<string, unknown>;
            const sku = String(o.skuCode ?? o.sku ?? '').trim().toUpperCase();
            return sku === key;
        });
    });

    const reduction = removedLines.reduce((sum, line) => sum + flatUveraaAddonPrice(line.uveraaAmount), 0);
    const newFinalMRP = Math.max(0, Math.round(previousFinalMRP - reduction));

    return {
        removedSkuCodes: matchedCodes,
        removedLines,
        reduction,
        previousFinalMRP,
        newFinalMRP,
    };
}

/** Apply reduced kit MRP onto the stored IPD pricing JSON (checkout source of truth). */
export function applyFinalMrpReductionToPricing(
    previousPricing: Record<string, unknown> | null | undefined,
    newFinalMRP: number,
): Record<string, unknown> {
    const base = { ...(previousPricing ?? {}) };
    const prevOverride =
        base._adminOverride && typeof base._adminOverride === 'object' && !Array.isArray(base._adminOverride)
            ? { ...(base._adminOverride as Record<string, unknown>) }
            : {};

    return {
        ...base,
        finalMRP: newFinalMRP,
        price: newFinalMRP,
        // Keep admin document display aligned with checkout after live stack recalculation.
        _adminOverride: {
            ...prevOverride,
            finalMRP: newFinalMRP,
        },
    };
}

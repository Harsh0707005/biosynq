import { prisma } from '@/lib/prisma/db';
import { computeKitCheckoutTotals, type KitCheckoutTotals } from '@/lib/pricing/kitCheckoutPricing';
import { getEffectiveFinalMrp } from '@/lib/pricing/adminOverride';
import { countPaidKitOrders, getFoundersDiscountAmount } from '@/lib/payment/foundersDiscount';
import { pickLatestReleasedIpd } from '@/lib/ipd/pickLatestReleasedIpd';
import type { DynamicStackItem } from '@/lib/pricing/dynamicPricing';
import type { SkuEntry } from '@/lib/pricing/skuMasterTypes';
import { MONTHLY_KIT_PRICE_INR } from '@/lib/plan/pricing';

function isDynamicStackItem(value: unknown): value is DynamicStackItem {
    if (!value || typeof value !== 'object') return false;
    const item = value as Record<string, unknown>;
    return typeof item.skuCode === 'string' && typeof item.name === 'string';
}

export type ResolvedKitCheckoutAmount = {
    authorizedAmount: number;
    foundersDiscountAmount: number;
    totals: KitCheckoutTotals;
    selectedOptionalSkuCodes: string[];
};

/**
 * Single source of truth for kit pre-discount totals at checkout.
 * Must stay in sync with preview-price and create-order.
 */
export async function resolveKitCheckoutAmount(input: {
    userId: string;
    selectedOptionalSkuCodes: string[];
    skuMaster: Record<string, SkuEntry>;
}): Promise<ResolvedKitCheckoutAmount | null> {
    const selectedOptionalSkuCodes = input.selectedOptionalSkuCodes.map((c) => String(c));

    const allIpds = await prisma.iPD.findMany({
        where: { userId: input.userId },
        orderBy: { version: 'desc' },
        take: 10,
        select: { clinicalEvaluation: true, foundersDiscount: true, state: true, pricing: true },
    });
    const ipd = pickLatestReleasedIpd(allIpds) || allIpds[0] || null;

    const ce = (ipd?.clinicalEvaluation ?? {}) as Record<string, unknown>;
    const stack = (ce.stack ?? {}) as Record<string, unknown>;
    if (!Array.isArray(stack.mandatory)) return null;

    const mandatory = (stack.mandatory as unknown[]).filter(isDynamicStackItem);
    const allOptional = (Array.isArray(stack.optional) ? stack.optional : []).filter(isDynamicStackItem);

    const storedP = ipd?.pricing as Record<string, unknown> | null;
    const storedConfig = storedP?.pricingConfig as Parameters<typeof computeKitCheckoutTotals>[5];
    const storedFinalMRP = getEffectiveFinalMrp(storedP);

    const paidKitCount = await countPaidKitOrders(input.userId);

    // Every kit after the first is a flat monthly price for the doctor's core kit. Add-ons are not
    // offered, so whatever a client sends is ignored.
    if (paidKitCount >= 1) {
        const base = computeKitCheckoutTotals(mandatory, allOptional, [], input.skuMaster, storedFinalMRP, storedConfig);
        return {
            authorizedAmount: MONTHLY_KIT_PRICE_INR,
            foundersDiscountAmount: 0,
            totals: {
                ...base,
                finalMRP: MONTHLY_KIT_PRICE_INR,
                corePrice: MONTHLY_KIT_PRICE_INR,
                totalOptionalAddon: 0,
                selectedOptionalAddon: 0,
                preDiscountTotal: MONTHLY_KIT_PRICE_INR,
            },
            selectedOptionalSkuCodes: [],
        };
    }

    const totals = computeKitCheckoutTotals(
        mandatory,
        allOptional,
        selectedOptionalSkuCodes,
        input.skuMaster,
        storedFinalMRP,
        storedConfig,
    );

    return {
        authorizedAmount: Math.round(totals.preDiscountTotal),
        foundersDiscountAmount: getFoundersDiscountAmount(Boolean(ipd?.foundersDiscount), paidKitCount),
        totals,
        selectedOptionalSkuCodes,
    };
}

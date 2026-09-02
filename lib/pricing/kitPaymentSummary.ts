/**
 * The kit figures a user sees on the dashboard's "Review & Pay" flow with every optional
 * add-on selected (its default state) — same IPD resolution and formula as
 * app/api/payment/preview-price/route.ts, so an outbound WhatsApp payment nudge quotes
 * exactly what the recipient lands on in the checkout modal.
 */
import { prisma } from '@/lib/prisma/db';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { computeKitCheckoutTotals } from '@/lib/pricing/kitCheckoutPricing';
import { getEffectiveFinalMrp } from '@/lib/pricing/adminOverride';
import { pickLatestReleasedIpd } from '@/lib/ipd/pickLatestReleasedIpd';
import type { DynamicStackItem } from '@/lib/pricing/dynamicStackTypes';

export interface KitPaymentSummary {
    /** Payable ₹, all optionals included, founders discount already subtracted. */
    amount: number;
    /** Mandatory + optional SKUs in the kit. */
    supplementCount: number;
}

const FOUNDERS_DISCOUNT_INR = 1000;

function isDynamicStackItem(value: unknown): value is DynamicStackItem {
    if (!value || typeof value !== 'object') return false;
    const item = value as Record<string, unknown>;
    return typeof item.skuCode === 'string' && typeof item.name === 'string';
}

/** Returns null when the user has no priced plan yet — callers must not quote a price then. */
export async function getKitPaymentSummary(userId: string): Promise<KitPaymentSummary | null> {
    const allIpds = await prisma.iPD.findMany({
        where: { userId },
        orderBy: { version: 'desc' },
        take: 10,
        select: { clinicalEvaluation: true, foundersDiscount: true, state: true, pricing: true },
    });
    const ipd = pickLatestReleasedIpd(allIpds) || allIpds[0] || null;

    if (!ipd?.clinicalEvaluation) return null;

    const ce = ipd.clinicalEvaluation as Record<string, unknown>;
    const stack = (ce.stack ?? {}) as Record<string, unknown>;
    if (!Array.isArray(stack.mandatory)) return null;

    const mandatory = (stack.mandatory as unknown[]).filter(isDynamicStackItem);
    const optional = (Array.isArray(stack.optional) ? stack.optional : []).filter(isDynamicStackItem);
    if (!mandatory.length) return null;

    const skuMaster = await ensureSkuMasterLoaded();
    const storedP = ipd.pricing as Record<string, unknown> | null;
    const storedFinalMRP = getEffectiveFinalMrp(storedP);
    const storedConfig = storedP?.pricingConfig as Parameters<typeof computeKitCheckoutTotals>[5];

    const totals = computeKitCheckoutTotals(
        mandatory,
        optional,
        optional.map((item) => String(item.skuCode || '')),
        skuMaster,
        storedFinalMRP,
        storedConfig,
    );

    const amount = Math.max(
        0,
        Math.round(totals.preDiscountTotal) - (ipd.foundersDiscount ? FOUNDERS_DISCOUNT_INR : 0),
    );
    if (amount <= 0) return null;

    return { amount, supplementCount: mandatory.length + optional.length };
}

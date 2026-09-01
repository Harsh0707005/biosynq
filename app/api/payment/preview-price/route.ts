import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import type { DynamicStackItem } from '@/lib/pricing/dynamicPricing';
import { applyPromoCodeToAmount } from '@/lib/payment/promoCodes';
import { computeKitCheckoutTotals } from '@/lib/pricing/kitCheckoutPricing';
import { getEffectiveFinalMrp } from '@/lib/pricing/adminOverride';
import { countPaidKitOrders, getFoundersDiscountAmount } from '@/lib/payment/foundersDiscount';
import {
    getDeliveryBoxDiscountAmount,
    parseIncludeDeliveryBox,
} from '@/lib/payment/deliveryBox';

function isDynamicStackItem(value: unknown): value is DynamicStackItem {
    if (!value || typeof value !== 'object') {
        return false;
    }
    const item = value as Record<string, unknown>;
    return typeof item.skuCode === 'string' && typeof item.name === 'string';
}

export async function POST(req: NextRequest) {
    const session = await getSession();
    if (!session?.userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    await ensureSkuMasterLoaded();
    const skuMaster = getSkuMaster();

    let selectedOptionalSkuCodes: string[] = [];
    let promoCode = '';
    let includeDeliveryBox = true;
    try {
        const body = await req.json();
        selectedOptionalSkuCodes = Array.isArray(body.selectedOptionalSkuCodes)
            ? body.selectedOptionalSkuCodes
            : [];
        promoCode = typeof body?.promoCode === 'string' ? body.promoCode : '';
        includeDeliveryBox = parseIncludeDeliveryBox(body?.includeDeliveryBox);
    } catch {
        /* empty body = no optionals selected */
    }

    const allIpds = await prisma.iPD.findMany({
        where: { userId: session.userId },
        orderBy: { version: 'desc' },
        take: 10,
        select: { clinicalEvaluation: true, foundersDiscount: true, state: true, pricing: true },
    });
    const RELEASED_STATES = ['ACTIVE_CYCLE', 'REVIEW_WINDOW', 'PAUSED', 'TERMINATED'];
    const ipd =
        allIpds.find((i) => i.state === 'ADMIN_APPROVED') ||
        allIpds.find((i) => RELEASED_STATES.includes(i.state)) ||
        allIpds[0] ||
        null;

    if (!ipd?.clinicalEvaluation) {
        return NextResponse.json({ error: 'No approved plan found' }, { status: 404 });
    }

    const ce = ipd.clinicalEvaluation as Record<string, unknown>;
    const stack = (ce.stack ?? {}) as Record<string, unknown>;
    if (!Array.isArray(stack.mandatory)) {
        return NextResponse.json({ error: 'No stack in plan' }, { status: 404 });
    }

    const mandatory = (stack.mandatory as unknown[]).filter(isDynamicStackItem);
    const allOptional = (Array.isArray(stack.optional) ? stack.optional : []).filter(isDynamicStackItem);
    const selectedOptional = allOptional.filter((item) =>
        selectedOptionalSkuCodes.includes(String(item.skuCode || '')),
    );

    // Use the pricing config stored in the IPD (set at generation time with the live rulebook)
    // so every recalculation on this surface uses the same assumptions.
    const storedP = (ipd as any)?.pricing as Record<string, any> | null;
    const storedConfig = (storedP?.pricingConfig ?? undefined) as Parameters<
        typeof computeKitCheckoutTotals
    >[5];
    const storedFinalMRP = getEffectiveFinalMrp(storedP);

    const selectedCodes = selectedOptional.map((item) => String(item.skuCode || ''));
    const totals = computeKitCheckoutTotals(
        mandatory,
        allOptional,
        selectedCodes,
        skuMaster,
        storedFinalMRP,
        storedConfig,
    );

    const totalFinalMRP = Math.round(totals.preDiscountTotal);
    const mandatoryRetail = totals.lines
        .filter((l) => l.tier === 'mandatory')
        .reduce((sum, l) => sum + l.cbvAmount, 0);
    const selectedOptionalRetail = totals.lines
        .filter((l) => l.tier === 'optional' && selectedCodes.includes(l.skuId))
        .reduce((sum, l) => sum + l.cbvAmount, 0);
    const totalSeparatePrice = mandatoryRetail + selectedOptionalRetail;
    const savingsPercent =
        totalSeparatePrice > 0
            ? Math.round(((totalSeparatePrice - totalFinalMRP) / totalSeparatePrice) * 100)
            : 0;

    let appliedPromo = null;
    if (promoCode.trim()) {
        try {
            appliedPromo = await applyPromoCodeToAmount(totalFinalMRP, promoCode);
        } catch (promoError) {
            return NextResponse.json(
                { error: promoError instanceof Error ? promoError.message : 'Invalid promo code.' },
                { status: 400 },
            );
        }
    }

    const foundersDiscountAmount = getFoundersDiscountAmount(
        Boolean(ipd?.foundersDiscount),
        await countPaidKitOrders(session.userId),
    );
    const deliveryBoxDiscountAmount = getDeliveryBoxDiscountAmount(includeDeliveryBox);
    const basePayable = appliedPromo?.finalAmount ?? totalFinalMRP;

    return NextResponse.json({
        basePrice: Math.max(0, Math.round(totals.corePrice) - foundersDiscountAmount),
        totalPrice: totalFinalMRP,
        payablePrice: Math.max(0, basePayable - foundersDiscountAmount - deliveryBoxDiscountAmount),
        discountAmount: appliedPromo?.discountAmount ?? 0,
        appliedPromoCode: appliedPromo?.code ?? null,
        totalSeparatePrice: totalSeparatePrice,
        savingsPercent: savingsPercent,
        foundersDiscountAmount,
        deliveryBoxDiscountAmount,
        includeDeliveryBox,
    });
}

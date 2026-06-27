import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { calculateDynamicPricing } from '@/lib/pricing/dynamicPricing';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import type { DynamicStackItem } from '@/lib/pricing/dynamicPricing';
import { applyPromoCodeToAmount } from '@/lib/payment/promoCodes';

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
    try {
        const body = await req.json();
        selectedOptionalSkuCodes = Array.isArray(body.selectedOptionalSkuCodes)
            ? body.selectedOptionalSkuCodes
            : [];
        promoCode = typeof body?.promoCode === 'string' ? body.promoCode : '';
    } catch {
        /* empty body = no optionals selected */
    }

    const allIpds = await prisma.iPD.findMany({
        where: { userId: session.userId },
        orderBy: { version: 'desc' },
        take: 10,
        select: { clinicalEvaluation: true, foundersDiscount: true, state: true },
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

    const baseResult = calculateDynamicPricing(mandatory, skuMaster);
    const totalResult =
        selectedOptional.length > 0
            ? calculateDynamicPricing([...mandatory, ...selectedOptional], skuMaster)
            : baseResult;

    let appliedPromo = null;
    if (promoCode.trim()) {
        try {
            appliedPromo = await applyPromoCodeToAmount(totalResult.finalMRP, promoCode);
        } catch (promoError) {
            return NextResponse.json(
                { error: promoError instanceof Error ? promoError.message : 'Invalid promo code.' },
                { status: 400 },
            );
        }
    }

    const foundersDiscountAmount = ipd?.foundersDiscount ? 1000 : 0;
    const basePayable = appliedPromo?.finalAmount ?? totalResult.finalMRP;

    return NextResponse.json({
        basePrice: Math.max(0, baseResult.finalMRP - foundersDiscountAmount),
        totalPrice: totalResult.finalMRP,
        payablePrice: Math.max(0, basePayable - foundersDiscountAmount),
        discountAmount: appliedPromo?.discountAmount ?? 0,
        appliedPromoCode: appliedPromo?.code ?? null,
        totalSeparatePrice: totalResult.totalSeparatePrice,
        savingsPercent: totalResult.savingsPercent,
        foundersDiscountAmount,
    });
}

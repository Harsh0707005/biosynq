import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { calculateDynamicPricing } from '@/lib/pricing/dynamicPricing';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import type { DynamicStackItem } from '@/lib/pricing/dynamicPricing';
import { applyPromoCodeToAmount } from '@/lib/payment/promoCodes';
import { buildSkuPricingLinesFromStack } from '@/lib/pricing/skuPricingLines';

// Each selected optional add-on adds its own IPD-stored Uveraa amount (COGS-based line
// price) times this multiplier — a flat per-item add, independent of the rest of the stack.
const OPTIONAL_ADDON_MULTIPLIER = 1.6;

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
    const storedConfig = (storedP?.pricingConfig ?? undefined) as Parameters<typeof calculateDynamicPricing>[2];
    const storedMandatoryMRP: number | null =
        typeof storedP?.mandatoryMRP === 'number' && storedP.mandatoryMRP > 0
            ? storedP.mandatoryMRP : null;

    const baseCalc = calculateDynamicPricing(mandatory, skuMaster, storedConfig);
    // Prefer the stored mandatory price; fall back to the recalculated value for old IPDs.
    const baseResult = storedMandatoryMRP
        ? { ...baseCalc, finalMRP: storedMandatoryMRP }
        : baseCalc;

    // Each optional add-on's price impact is its own IPD-stored Uveraa (COGS) line amount ×
    // the multiplier — flat per item, not a re-run of the whole-stack margin formula.
    const skuPricingLines = buildSkuPricingLinesFromStack(mandatory, allOptional, null, skuMaster);
    const optionalLineByCode = new Map(
        skuPricingLines.filter((l) => l.tier === 'optional').map((l) => [l.skuId, l]),
    );
    let optionalAddonTotal = 0;
    let optionalRetailTotal = 0;
    for (const item of selectedOptional) {
        const line = optionalLineByCode.get(String(item.skuCode || ''));
        if (!line) continue;
        optionalAddonTotal += line.uveraaAmount * OPTIONAL_ADDON_MULTIPLIER;
        optionalRetailTotal += line.cbvAmount;
    }

    const totalFinalMRP = Math.round(baseResult.finalMRP + optionalAddonTotal);
    const totalSeparatePrice = baseResult.totalSeparatePrice + optionalRetailTotal;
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

    const foundersDiscountAmount = ipd?.foundersDiscount ? 1000 : 0;
    const basePayable = appliedPromo?.finalAmount ?? totalFinalMRP;

    return NextResponse.json({
        basePrice: Math.max(0, baseResult.finalMRP - foundersDiscountAmount),
        totalPrice: totalFinalMRP,
        payablePrice: Math.max(0, basePayable - foundersDiscountAmount),
        discountAmount: appliedPromo?.discountAmount ?? 0,
        appliedPromoCode: appliedPromo?.code ?? null,
        totalSeparatePrice: totalSeparatePrice,
        savingsPercent: savingsPercent,
        foundersDiscountAmount,
    });
}

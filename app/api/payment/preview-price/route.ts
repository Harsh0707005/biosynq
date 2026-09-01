import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import { applyPromoCodeToAmount } from '@/lib/payment/promoCodes';
import { resolveKitCheckoutAmount } from '@/lib/payment/resolveKitCheckoutAmount';
import { countPaidKitOrders } from '@/lib/payment/foundersDiscount';
import {
    getDeliveryBoxDiscountAmount,
    parseIncludeDeliveryBox,
} from '@/lib/payment/deliveryBox';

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

    const resolved = await resolveKitCheckoutAmount({
        userId: session.userId,
        selectedOptionalSkuCodes,
        skuMaster,
    });
    if (!resolved) {
        return NextResponse.json({ error: 'No approved plan found' }, { status: 404 });
    }

    const { authorizedAmount: totalFinalMRP, foundersDiscountAmount, totals, selectedOptionalSkuCodes: selectedCodes } =
        resolved;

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
            const paidKitCount = await countPaidKitOrders(session.userId);
            appliedPromo = await applyPromoCodeToAmount(totalFinalMRP, promoCode, {
                paidKitCount,
            });
        } catch (promoError) {
            return NextResponse.json(
                { error: promoError instanceof Error ? promoError.message : 'Invalid promo code.' },
                { status: 400 },
            );
        }
    }

    const deliveryBoxDiscountAmount = getDeliveryBoxDiscountAmount(includeDeliveryBox);
    const basePayable = appliedPromo?.finalAmount ?? totalFinalMRP;

    return NextResponse.json({
        basePrice: Math.max(0, Math.round(totals.corePrice) - foundersDiscountAmount),
        totalPrice: totalFinalMRP,
        payablePrice: Math.max(0, basePayable - foundersDiscountAmount - deliveryBoxDiscountAmount),
        discountAmount: appliedPromo?.discountAmount ?? 0,
        appliedPromoCode: appliedPromo?.code ?? null,
        totalSeparatePrice,
        savingsPercent,
        foundersDiscountAmount,
        deliveryBoxDiscountAmount,
        includeDeliveryBox,
    });
}

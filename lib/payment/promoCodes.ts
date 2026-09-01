import { prisma } from '@/lib/prisma/db';
import { isPromoEligibleForPaidKitCount } from '@/lib/payment/promoEligibility';

export type AppliedPromo = {
    promoCodeId: string;
    code: string;
    type: 'PERCENT' | 'FIXED';
    value: number;
    discountAmount: number;
    finalAmount: number;
};

type ApplyPromoOptions = {
    /** When true, atomically increments usedCount — only call after payment succeeds. */
    consume?: boolean;
    /** User's paid kit count — gates Month 1 vs Month 2 eligibility. */
    paidKitCount?: number;
};

/**
 * Atomically consume a limited-use promo code after successful payment.
 */
export async function consumePromoCode(promoCodeId: string): Promise<void> {
    const promo = await prisma.promoCode.findUnique({
        where: { id: promoCodeId },
        select: { maxUses: true },
    });
    if (!promo?.maxUses) return;

    const consumed = await prisma.promoCode.updateMany({
        where: { id: promoCodeId, maxUses: { not: null }, usedCount: { lt: promo.maxUses } },
        data: { usedCount: { increment: 1 } },
    });
    if (consumed.count !== 1) {
        throw new Error('This one-time promo code has already been used.');
    }
}

export async function applyPromoCodeToAmount(
    amount: number,
    promoCodeRaw?: string | null,
    opts?: ApplyPromoOptions,
): Promise<AppliedPromo | null> {
    const normalizedCode = (promoCodeRaw || '').trim().toUpperCase();
    if (!normalizedCode) return null;

    const promo = await prisma.promoCode.findUnique({
        where: { code: normalizedCode },
        select: {
            id: true,
            code: true,
            type: true,
            value: true,
            isActive: true,
            maxUses: true,
            usedCount: true,
            expiresAt: true,
            eligibleMonth1: true,
            eligibleMonth2: true,
        },
    });

    if (!promo || !promo.isActive) {
        throw new Error('Invalid or inactive promo code.');
    }

    if (
        opts?.paidKitCount != null &&
        !isPromoEligibleForPaidKitCount(promo.eligibleMonth1, promo.eligibleMonth2, opts.paidKitCount)
    ) {
        throw new Error('This promo code is not available for your checkout cycle.');
    }

    if (promo.maxUses != null && promo.usedCount >= promo.maxUses) {
        throw new Error('This one-time promo code has already been used.');
    }

    if (promo.expiresAt != null && new Date(promo.expiresAt) <= new Date()) {
        throw new Error('This promo code has expired.');
    }

    if (promo.type !== 'PERCENT' && promo.type !== 'FIXED') {
        throw new Error('Promo code configuration is invalid.');
    }

    let discount = 0;
    if (promo.type === 'PERCENT') {
        if (promo.value <= 0 || promo.value > 100) {
            throw new Error('Promo code configuration is invalid.');
        }
        discount = (amount * promo.value) / 100;
    } else {
        if (promo.value <= 0) {
            throw new Error('Promo code configuration is invalid.');
        }
        discount = promo.value;
    }

    const roundedDiscount = Math.min(amount, Math.round(discount * 100) / 100);
    const finalAmount = Math.max(0, Math.round((amount - roundedDiscount) * 100) / 100);

    if (opts?.consume) {
        await consumePromoCode(promo.id);
    }

    return {
        promoCodeId: promo.id,
        code: promo.code,
        type: promo.type,
        value: promo.value,
        discountAmount: roundedDiscount,
        finalAmount,
    };
}

/** Consume the promo attached to a paid order (by Razorpay order id). */
export async function consumePromoForRazorpayOrder(razorpayOrderId: string): Promise<void> {
    const order = await prisma.order.findFirst({
        where: { orderId: razorpayOrderId },
        select: { promoCodeId: true },
    });
    if (order?.promoCodeId) {
        await consumePromoCode(order.promoCodeId);
    }
}

/** Close abandoned checkout attempts so promo + Razorpay can be retried cleanly. */
export async function expirePendingCheckoutOrders(userId: string): Promise<void> {
    await prisma.order.updateMany({
        where: { userId, status: 'pending' },
        data: { status: 'failed' },
    });
}

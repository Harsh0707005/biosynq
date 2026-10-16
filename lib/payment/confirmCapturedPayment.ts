/**
 * Marks an order paid once Razorpay has actually captured its money, whoever notices first.
 *
 * Normally the customer's browser calls /api/payment/verify straight after paying. If the tab closes,
 * a UPI app takes over the screen, or the connection drops, that call never happens: the money is taken
 * but the order stays "pending", so it never reaches the ops panel and no kit is made. This is the same
 * confirmation, callable from the Razorpay webhook and from a sweep that asks Razorpay about orders
 * still pending, so a captured payment is never left unrecorded.
 *
 * Safe to run any number of times for one order: only the pending → paid step does the work.
 */
import { prisma } from '@/lib/prisma/db';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';
import { withUvOrderId } from '@/lib/payment/uvOrderId';
import { finalizePaidOrderExtras } from '@/lib/payment/persistPaidOrder';
import { consumePromoForRazorpayOrder } from '@/lib/payment/promoCodes';
import { notifyUserOrderStatusEmail } from '@/lib/email/orderLifecycleEmails';
import { notifyAdminsOrderEnteredOps } from '@/lib/ops/notifyAdminsOrderEnteredOps';
import { reportPurchaseToMeta } from '@/lib/analytics/metaCapi';
import { UNPAID_ORDER_STATUSES } from '@/lib/plan/bloodStep';
import { logAppError } from '@/lib/logging/appErrorLog';

export type ConfirmResult = 'confirmed' | 'already_paid' | 'not_found' | 'amount_mismatch';

export async function confirmCapturedPayment(input: {
    razorpayOrderId: string;
    paymentId: string;
    /** What Razorpay says it captured, in paise. Checked against the order when given. */
    capturedPaise?: number;
    eventTime?: number;
}): Promise<ConfirmResult> {
    const order = await prisma.order.findUnique({
        where: { orderId: input.razorpayOrderId },
        select: { id: true, userId: true, status: true, amount: true, promoCodeId: true },
    });
    if (!order) return 'not_found';

    if (!UNPAID_ORDER_STATUSES.includes(order.status)) {
        // Already confirmed (usually by the browser); make sure Meta has heard about it.
        await reportPurchaseToMeta(order.id, { eventTime: input.eventTime });
        return 'already_paid';
    }

    if (input.capturedPaise != null && Math.abs(input.capturedPaise - Math.round(order.amount * 100)) > 100) {
        logAppError('payment.confirm.amount_mismatch', new Error('captured amount differs from the order'), {
            orderId: order.id,
            capturedPaise: input.capturedPaise,
            orderAmount: order.amount,
        });
        return 'amount_mismatch';
    }

    let paid;
    try {
        // The status in the filter makes this the one place that can win the pending → paid step.
        paid = await withUvOrderId((uvOrderId) =>
            prisma.order.update({
                where: { id: order.id, status: { in: UNPAID_ORDER_STATUSES } },
                data: { status: 'NEW', uvOrderId, paymentId: input.paymentId },
                select: { id: true, uvOrderId: true, amount: true, currency: true, shippingAddress: true },
            }),
        );
    } catch {
        // Someone else confirmed it between the read and the write.
        return 'already_paid';
    }

    await finalizePaidOrderExtras(order.userId, paid.id);
    if (order.promoCodeId) await consumePromoForRazorpayOrder(input.razorpayOrderId);

    await Promise.allSettled([
        notifyUserOrderStatusEmail({
            userId: order.userId,
            status: 'NEW',
            orderId: paid.id,
            uvOrderId: paid.uvOrderId,
            amount: paid.amount,
            currency: paid.currency,
            shippingAddress: paid.shippingAddress,
        }),
        notifyAdminsOrderEnteredOps({
            userId: order.userId,
            orderId: paid.id,
            uvOrderId: paid.uvOrderId,
            amount: paid.amount,
            currency: paid.currency,
        }),
        reportPurchaseToMeta(paid.id, { eventTime: input.eventTime }),
    ]);
    return 'confirmed';
}

type RazorpayPayment = { id: string; status: string; amount: number; created_at: number };

/**
 * Asks Razorpay about recent orders still pending and confirms the ones whose money was captured.
 * Orders under three minutes old are left alone: their customer may still be paying.
 */
export async function reconcileCapturedPayments(): Promise<{ checked: number; confirmed: string[] }> {
    const creds = getRazorpayCredentials();
    if (!creds || creds.mode !== 'live') return { checked: 0, confirmed: [] };
    const auth = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString('base64');

    const rows = await prisma.order.findMany({
        where: {
            status: { in: ['pending', 'failed'] },
            paymentGateway: 'razorpay',
            orderId: { startsWith: 'order_' },
            paymentId: null,
            createdAt: { gte: new Date(Date.now() - 3 * 24 * 3600 * 1000), lte: new Date(Date.now() - 3 * 60 * 1000) },
        },
        select: { orderId: true, id: true },
        take: 50,
    });
    const pending = rows.filter((r): r is { orderId: string; id: string } => typeof r.orderId === 'string');

    const confirmed: string[] = [];
    for (const row of pending) {
        try {
            const res = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(row.orderId)}/payments`, {
                headers: { Authorization: `Basic ${auth}` },
            });
            if (!res.ok) continue;
            const data = (await res.json()) as { items?: RazorpayPayment[] };
            const captured = data.items?.find((p) => p.status === 'captured');
            if (!captured) continue;
            const result = await confirmCapturedPayment({
                razorpayOrderId: row.orderId,
                paymentId: captured.id,
                capturedPaise: captured.amount,
                eventTime: captured.created_at,
            });
            if (result === 'confirmed') confirmed.push(row.id);
        } catch (err) {
            logAppError('payment.reconcile', err, { orderId: row.orderId });
        }
    }
    return { checked: pending.length, confirmed };
}

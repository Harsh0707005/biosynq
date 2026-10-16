import { NextRequest, NextResponse, after } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import crypto from 'crypto';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';
import { finalizePaidOrderExtras } from '@/lib/payment/persistPaidOrder';
import { consumePromoForRazorpayOrder } from '@/lib/payment/promoCodes';
import { notifyUserOrderStatusEmail } from '@/lib/email/orderLifecycleEmails';
import { withUvOrderId } from '@/lib/payment/uvOrderId';
import { notifyAdminsOrderEnteredOps } from '@/lib/ops/notifyAdminsOrderEnteredOps';
import { reportPurchaseToMeta } from '@/lib/analytics/metaCapi';

function queuePaymentConfirmedEmails(userId: string, order: {
    id: string;
    uvOrderId: string | null;
    amount: number;
    currency: string;
    shippingAddress: string | null;
}) {
    after(async () => {
        await Promise.allSettled([
            notifyUserOrderStatusEmail({
                userId,
                status: 'NEW',
                orderId: order.id,
                uvOrderId: order.uvOrderId,
                amount: order.amount,
                currency: order.currency,
                shippingAddress: order.shippingAddress,
            }).catch((err) =>
                console.error('[payment/verify] order lifecycle email error:', err),
            ),
            notifyAdminsOrderEnteredOps({
                userId,
                orderId: order.id,
                uvOrderId: order.uvOrderId,
                amount: order.amount,
                currency: order.currency,
            }).catch((err) =>
                console.error('[payment/verify] admin ops notification error:', err),
            ),
        ]);
    });
}

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { orderId, paymentId, signature, isMock } = await req.json();

        if (isMock) {
            let paidOrder: {
                id: string;
                uvOrderId: string | null;
                amount: number;
                currency: string;
                shippingAddress: string | null;
            } | null = null;
            try {
                const updated = await withUvOrderId((uvOrderId) => prisma.order.update({
                    where: { orderId: orderId },
                    data: {
                        status: 'NEW',
                        uvOrderId,
                        paymentId: paymentId || 'mock_payment_id',
                    },
                    select: {
                        id: true,
                        uvOrderId: true,
                        amount: true,
                        currency: true,
                        shippingAddress: true,
                        promoCodeId: true,
                    },
                }));
                await finalizePaidOrderExtras(session.userId, updated.id);
                if (updated.promoCodeId) {
                    await consumePromoForRazorpayOrder(orderId);
                }
                paidOrder = updated;
            } catch {
                try {
                    const created = await withUvOrderId((uvOrderId) => prisma.order.create({
                        data: {
                            userId: session.userId,
                            orderId: orderId,
                            uvOrderId,
                            amount: 2999,
                            currency: 'INR',
                            status: 'NEW',
                            paymentGateway: 'mock',
                            paymentId: paymentId || 'mock_payment_id',
                        },
                    }));
                    paidOrder = created;
                } catch (createError) {
                    console.error('Bypass DB create failed (ignoring for dev mode):', createError);
                }
            }
            if (paidOrder) {
                queuePaymentConfirmedEmails(session.userId, paidOrder);
            }
            return NextResponse.json({ success: true });
        }

        const creds = getRazorpayCredentials();
        if (!creds) {
            return NextResponse.json(
                { error: 'Payment verification is not configured for the current Razorpay mode.' },
                { status: 503 },
            );
        }

        const text = orderId + '|' + paymentId;
        const generated_signature = crypto
            .createHmac('sha256', creds.keySecret)
            .update(text)
            .digest('hex');

        if (generated_signature === signature) {
            const updated = await withUvOrderId((uvOrderId) => prisma.order.update({
                where: { orderId: orderId },
                data: {
                    status: 'NEW',
                    uvOrderId,
                    paymentId: paymentId,
                },
                select: {
                    id: true,
                    uvOrderId: true,
                    amount: true,
                    currency: true,
                    shippingAddress: true,
                    promoCodeId: true,
                },
            }));
            await finalizePaidOrderExtras(session.userId, updated.id);
            if (updated.promoCodeId) {
                await consumePromoForRazorpayOrder(orderId);
            }

            queuePaymentConfirmedEmails(session.userId, updated);

            // The sale, reported once from here: the money has been confirmed by Razorpay's signature.
            const client = {
                ip: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
                userAgent: req.headers.get('user-agent'),
            };
            after(() => reportPurchaseToMeta(updated.id, { client }).then(() => undefined));

            return NextResponse.json({ success: true });
        } else {
            await prisma.order.update({
                where: { orderId: orderId },
                data: { status: 'failed' },
            });

            return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
        }

    } catch (error) {
        console.error('Error verifying payment:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

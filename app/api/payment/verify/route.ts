import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import crypto from 'crypto';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';
import { finalizePaidOrderExtras } from '@/lib/payment/persistPaidOrder';
import { sendPhase3PaymentConfirmed } from '@/lib/whatsapp/journey/phase3Messages';

/** Generate UV-ORD-YYYYMMDD-XXXXX — sequential per calendar day */
async function generateUvOrderId(): Promise<string> {
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, ''); // YYYYMMDD
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const dayEnd   = new Date(dayStart.getTime() + 86_400_000);
    const count = await prisma.order.count({
        where: { uvOrderId: { not: null }, createdAt: { gte: dayStart, lt: dayEnd } },
    });
    const seq = String(count + 1).padStart(5, '0');
    return `UV-ORD-${dateStr}-${seq}`;
}

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { orderId, paymentId, signature, isMock } = await req.json();

        if (isMock) {
            const uvOrderId = await generateUvOrderId();
            try {
                const updated = await prisma.order.update({
                    where: { orderId: orderId },
                    data: {
                        status: 'NEW',
                        uvOrderId,
                        paymentId: paymentId || 'mock_payment_id',
                    },
                });
                await finalizePaidOrderExtras(session.userId, updated.id);
            } catch {
                try {
                    await prisma.order.create({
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
                    });
                } catch (createError) {
                    console.error('Bypass DB create failed (ignoring for dev mode):', createError);
                }
            }
            setImmediate(() => {
                sendPhase3PaymentConfirmed(session.userId).catch(err =>
                    console.error('[payment/verify] phase3 payment_confirmed hook error:', err)
                );
            });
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
            const uvOrderId = await generateUvOrderId();
            const updated = await prisma.order.update({
                where: { orderId: orderId },
                data: {
                    status: 'NEW',
                    uvOrderId,
                    paymentId: paymentId,
                },
            });
            await finalizePaidOrderExtras(session.userId, updated.id);

            setImmediate(() => {
                sendPhase3PaymentConfirmed(session.userId).catch(err =>
                    console.error('[payment/verify] phase3 payment_confirmed hook error:', err)
                );
            });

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

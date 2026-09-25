import { NextRequest, NextResponse } from 'next/server';
import { createHmac } from 'crypto';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';
import { getPlanBloodStep } from '@/lib/plan/bloodStep';

/**
 * Confirm the home-collection top-up.
 *
 * Kept apart from /api/payment/verify because that one mints a UV order id, which would turn
 * this into a second kit order for the person and put it in the ops queue.
 */
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { orderId, paymentId, signature, isMock } = await req.json().catch(() => ({}));
        if (!orderId) {
            return NextResponse.json({ error: 'Missing order id' }, { status: 400 });
        }

        const order = await prisma.order.findFirst({
            where: { orderId: String(orderId), userId: session.userId },
            select: { id: true, paidStackSnapshot: true },
        });
        if (!order) {
            return NextResponse.json({ error: 'Order not found' }, { status: 404 });
        }
        const snapshot = order.paidStackSnapshot as { checkoutKind?: unknown } | null;
        if (!snapshot || snapshot.checkoutKind !== 'blood_topup') {
            return NextResponse.json({ error: 'Not a collection top-up order' }, { status: 400 });
        }

        if (!isMock) {
            const creds = getRazorpayCredentials();
            if (!creds) {
                return NextResponse.json(
                    { error: 'Payment verification is not configured for the current Razorpay mode.' },
                    { status: 503 },
                );
            }
            const expected = createHmac('sha256', creds.keySecret)
                .update(`${orderId}|${paymentId}`)
                .digest('hex');
            if (expected !== signature) {
                await prisma.order.update({ where: { id: order.id }, data: { status: 'failed' } });
                return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
            }
        }

        await prisma.order.update({
            where: { id: order.id },
            data: { status: 'NEW', paymentId: paymentId ? String(paymentId) : 'mock_payment_id' },
        });

        return NextResponse.json({ success: true, step: await getPlanBloodStep(session.userId) });
    } catch (error) {
        console.error('[plan/blood-step/topup/verify]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

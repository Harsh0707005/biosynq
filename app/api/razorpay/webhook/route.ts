import { NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';
import { prisma } from '@/lib/prisma/db';
import { UNPAID_ORDER_STATUSES } from '@/lib/plan/bloodStep';
import { reportPurchaseToMeta } from '@/lib/analytics/metaCapi';

/**
 * Razorpay → Uveraa, when a payment is captured.
 *
 * Its one job is to make sure the sale reaches Meta even if the customer closed the tab before the
 * browser's own verify call ran. It reports through the same once-per-order claim as that call, so
 * Razorpay's retries and the verify step can never count a sale twice. It changes no order state.
 *
 * Set up in Razorpay → Settings → Webhooks: URL https://uveraa.com/api/razorpay/webhook, event
 * payment.captured, and the secret in RAZORPAY_WEBHOOK_SECRET.
 */
export async function POST(req: NextRequest) {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
    if (!secret) return new NextResponse('not configured', { status: 503 });

    // The raw body: signing is over the exact bytes, so it must not be parsed first.
    const raw = await req.text();
    const received = req.headers.get('x-razorpay-signature') ?? '';
    const expected = createHmac('sha256', secret).update(raw).digest('hex');
    const a = Buffer.from(received, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
        return new NextResponse('invalid signature', { status: 400 });
    }

    let event: { event?: string; payload?: { payment?: { entity?: { order_id?: string; created_at?: number } } } };
    try {
        event = JSON.parse(raw);
    } catch {
        return new NextResponse('bad body', { status: 400 });
    }
    // 200 for everything else, so Razorpay stops retrying events we do not use.
    if (event.event !== 'payment.captured') return new NextResponse('ignored', { status: 200 });

    const payment = event.payload?.payment?.entity;
    if (!payment?.order_id) return new NextResponse('no order', { status: 200 });

    const order = await prisma.order.findUnique({
        where: { orderId: payment.order_id },
        select: { id: true, status: true },
    });
    if (!order) return new NextResponse('order not found', { status: 200 });

    // The browser's verify call normally confirms the order within seconds. Until it has, ask Razorpay
    // to try again later rather than reporting a sale the order table does not yet show as paid.
    if (UNPAID_ORDER_STATUSES.includes(order.status)) return new NextResponse('not confirmed yet', { status: 503 });

    const result = await reportPurchaseToMeta(order.id, { eventTime: payment.created_at });
    return new NextResponse(result === 'failed' ? 'retry' : 'ok', { status: result === 'failed' ? 500 : 200 });
}

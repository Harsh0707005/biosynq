import { NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';
import { confirmCapturedPayment } from '@/lib/payment/confirmCapturedPayment';

/**
 * Razorpay → Uveraa, when a payment is captured.
 *
 * Its job is to make sure a captured payment is recorded even if the customer closed the tab (or a UPI
 * app took over the screen) before the browser's own verify call ran: the order is marked paid, sent to
 * ops, and reported to Meta, exactly as verify would have. Razorpay's retries and the verify call can
 * overlap safely, because only the pending → paid step does anything.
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

    let event: { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string; amount?: number; created_at?: number } } } };
    try {
        event = JSON.parse(raw);
    } catch {
        return new NextResponse('bad body', { status: 400 });
    }
    // 200 for everything else, so Razorpay stops retrying events we do not use.
    if (event.event !== 'payment.captured') return new NextResponse('ignored', { status: 200 });

    const payment = event.payload?.payment?.entity;
    if (!payment?.order_id || !payment.id) return new NextResponse('no order', { status: 200 });

    const result = await confirmCapturedPayment({
        razorpayOrderId: payment.order_id,
        paymentId: payment.id,
        capturedPaise: payment.amount,
        eventTime: payment.created_at,
    });
    // An order we do not know, or one whose amount does not match, is not something a retry will fix.
    return new NextResponse(result, { status: 200 });
}

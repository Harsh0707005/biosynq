import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';
import { consumePromoForRazorpayOrder } from '@/lib/payment/promoCodes';

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { orderId, paymentId, signature, isMock } = await req.json();
    if (!orderId || !paymentId) {
      return NextResponse.json({ error: 'Missing payment details' }, { status: 400 });
    }

    if (isMock) {
      await prisma.order.updateMany({
        where: { orderId, userId: session.userId },
        data: {
          status: 'NEW',
          paymentId: paymentId || 'mock_payment_id',
        },
      });
      await consumePromoForRazorpayOrder(orderId);
      return NextResponse.json({ success: true });
    }

    const creds = getRazorpayCredentials();
    if (!creds) {
      return NextResponse.json(
        { error: 'Payment verification is not configured.' },
        { status: 503 },
      );
    }

    const expectedSignature = crypto
      .createHmac('sha256', creds.keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    if (expectedSignature !== signature) {
      await prisma.order.updateMany({
        where: { orderId, userId: session.userId },
        data: { status: 'failed' },
      });
      return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
    }

    await prisma.order.updateMany({
      where: { orderId, userId: session.userId },
      data: {
        status: 'NEW',
        paymentId,
      },
    });
    await consumePromoForRazorpayOrder(orderId);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error verifying Thyrocare booking payment:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

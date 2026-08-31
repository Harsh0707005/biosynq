import { NextRequest, NextResponse } from 'next/server';
import Razorpay from 'razorpay';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';
import { getThyrocarePriceInr } from '@/lib/settings/thyrocarePrice';
import { applyPromoCodeToAmount } from '@/lib/payment/promoCodes';

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const currentPriceInr = await getThyrocarePriceInr();
    const { amount, currency = 'INR', promoCode } = await req.json().catch(() => ({}));
    if (Number(amount) !== currentPriceInr) {
      return NextResponse.json(
        {
          error: `Invalid booking amount. Thyrocare booking amount is ₹${currentPriceInr}.`,
          expectedAmount: currentPriceInr,
        },
        { status: 400 },
      );
    }

    let appliedPromo = null;
    try {
      appliedPromo = await applyPromoCodeToAmount(currentPriceInr, promoCode, { consume: true });
    } catch (promoError) {
      return NextResponse.json(
        { error: promoError instanceof Error ? promoError.message : 'Invalid promo code.' },
        { status: 400 },
      );
    }
    const payableAmount = appliedPromo?.finalAmount ?? currentPriceInr;

    const duplicate = await prisma.bloodReport.findFirst({
      where: {
        userId: session.userId,
        OR: [
          { reportType: 'uploaded' },
          { reportType: 'thyrocare', status: { not: 'cancelled' } },
        ],
      },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: 'You already have a blood test upload or booking on file.' },
        { status: 409 },
      );
    }

    const creds = getRazorpayCredentials();
    if (!creds) {
      const mockOrderId = `order_blood_mock_${Date.now()}`;
      await prisma.order.create({
        data: {
          userId: session.userId,
          amount: payableAmount,
          currency,
          status: 'pending',
          paymentGateway: 'razorpay',
          orderId: mockOrderId,
          originalAmount: currentPriceInr,
          discountAmount: appliedPromo?.discountAmount ?? 0,
          promoCodeId: appliedPromo?.promoCodeId,
          promoCode: appliedPromo?.code,
        },
      });
      return NextResponse.json({
        orderId: mockOrderId,
        amount: payableAmount,
        currency,
        key: 'mock_key',
        isMock: true,
        discountAmount: appliedPromo?.discountAmount ?? 0,
        originalAmount: currentPriceInr,
        promoCode: appliedPromo?.code ?? null,
      });
    }

    const razorpay = new Razorpay({
      key_id: creds.keyId,
      key_secret: creds.keySecret,
    });

    const order = await razorpay.orders.create({
      amount: Math.round(payableAmount * 100),
      currency,
      receipt: `blood_test_${Date.now()}`,
      notes: {
        flow: 'thyrocare_booking',
        userId: session.userId,
      },
    });

    await prisma.order.create({
      data: {
        userId: session.userId,
        amount: payableAmount,
        currency,
        status: 'pending',
        paymentGateway: 'razorpay',
        orderId: order.id,
        originalAmount: currentPriceInr,
        discountAmount: appliedPromo?.discountAmount ?? 0,
        promoCodeId: appliedPromo?.promoCodeId,
        promoCode: appliedPromo?.code,
      },
    });

    return NextResponse.json({
      orderId: order.id,
      amount: payableAmount,
      currency,
      key: creds.keyId,
      isMock: false,
      discountAmount: appliedPromo?.discountAmount ?? 0,
      originalAmount: currentPriceInr,
      promoCode: appliedPromo?.code ?? null,
    });
  } catch (error) {
    console.error('Error creating Thyrocare booking order:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

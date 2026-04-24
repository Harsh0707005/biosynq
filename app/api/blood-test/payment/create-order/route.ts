import { NextRequest, NextResponse } from 'next/server';
import Razorpay from 'razorpay';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';
import { getThyrocarePriceInr } from '@/lib/settings/thyrocarePrice';

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const currentPriceInr = await getThyrocarePriceInr();
    const { amount, currency = 'INR' } = await req.json().catch(() => ({}));
    if (Number(amount) !== currentPriceInr) {
      return NextResponse.json(
        {
          error: `Invalid booking amount. Thyrocare booking amount is ₹${currentPriceInr}.`,
          expectedAmount: currentPriceInr,
        },
        { status: 400 },
      );
    }

    const duplicate = await prisma.bloodReport.findFirst({
      where: {
        userId: session.userId,
        OR: [{ reportType: 'uploaded' }, { reportType: 'thyrocare' }],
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
          amount: currentPriceInr,
          currency,
          status: 'pending',
          paymentGateway: 'razorpay',
          orderId: mockOrderId,
        },
      });
      return NextResponse.json({
        orderId: mockOrderId,
        amount: currentPriceInr,
        currency,
        key: 'mock_key',
        isMock: true,
      });
    }

    const razorpay = new Razorpay({
      key_id: creds.keyId,
      key_secret: creds.keySecret,
    });

    const order = await razorpay.orders.create({
      amount: currentPriceInr * 100,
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
        amount: currentPriceInr,
        currency,
        status: 'pending',
        paymentGateway: 'razorpay',
        orderId: order.id,
      },
    });

    return NextResponse.json({
      orderId: order.id,
      amount: currentPriceInr,
      currency,
      key: creds.keyId,
      isMock: false,
    });
  } catch (error) {
    console.error('Error creating Thyrocare booking order:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

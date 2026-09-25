import { NextResponse } from 'next/server';
import Razorpay from 'razorpay';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';
import { PLAN_BLOOD_PRICE_INR } from '@/lib/plan/pricing';
import { getPlanBloodStep } from '@/lib/plan/bloodStep';

/**
 * Home collection bought after checkout, by someone whose own report came up short.
 *
 * It is deliberately not a kit order: no UV order id is minted for it, so it never shows in
 * ops alongside real kit orders and never counts as a paid kit anywhere in the journey.
 */
export async function POST() {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const step = await getPlanBloodStep(session.userId);
        if (!step.paid) {
            return NextResponse.json({ error: 'Complete your payment first.' }, { status: 402 });
        }
        if (step.collectionPaid) {
            return NextResponse.json(
                { error: 'Home collection is already paid for.', code: 'ALREADY_PAID' },
                { status: 409 },
            );
        }

        const amount = PLAN_BLOOD_PRICE_INR;
        const snapshot = {
            checkoutKind: 'blood_topup',
            bloodAmount: amount,
            totalAmount: amount,
            label: 'Thyrocare home collection (added after checkout)',
        } as const;

        const orderData = {
            userId: session.userId,
            amount,
            currency: 'INR',
            status: 'pending',
            paymentGateway: 'razorpay',
            originalAmount: amount,
            discountAmount: 0,
            paidStackSnapshot: snapshot as unknown as Prisma.InputJsonValue,
            opsNotes: `blood_topup|₹${amount}`,
        };

        const creds = getRazorpayCredentials();
        if (!creds) {
            const mockOrderId = `order_topup_mock_${Date.now()}`;
            await prisma.order.create({ data: { ...orderData, orderId: mockOrderId } });
            return NextResponse.json({
                orderId: mockOrderId,
                amount,
                currency: 'INR',
                key: 'mock_key',
                isMock: true,
            });
        }

        const razorpay = new Razorpay({ key_id: creds.keyId, key_secret: creds.keySecret });
        const order = await razorpay.orders.create({
            amount: Math.round(amount * 100),
            currency: 'INR',
            receipt: `blood_topup_${Date.now()}`,
            notes: { flow: 'blood_topup', userId: session.userId },
        });

        await prisma.order.create({ data: { ...orderData, orderId: order.id } });

        return NextResponse.json({
            orderId: order.id,
            amount,
            currency: 'INR',
            key: creds.keyId,
            isMock: false,
        });
    } catch (error) {
        console.error('[plan/blood-step/topup/create-order]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

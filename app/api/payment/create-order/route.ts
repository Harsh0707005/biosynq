import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import Razorpay from 'razorpay';
import { getCurrentKitPricing } from '@/lib/pricing/getCurrentKitPricing';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';

const AMOUNT_TOLERANCE_INR = 1;

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { amount, currency = 'INR' } = await req.json();
        const requested = Number(amount);
        if (!Number.isFinite(requested) || requested <= 0) {
            return NextResponse.json({ error: 'Invalid amount' }, { status: 400 });
        }

        let authorizedAmount = requested;
        try {
            const kit = await getCurrentKitPricing(session.userId);
            if (!kit.price || kit.price <= 0) {
                return NextResponse.json(
                    { error: 'Kit pricing is not available for your account yet.' },
                    { status: 400 },
                );
            }
            if (Math.abs(requested - kit.price) > AMOUNT_TOLERANCE_INR) {
                return NextResponse.json(
                    {
                        error: 'Amount does not match your personalized kit price. Please refresh and try again.',
                        expectedAmount: kit.price,
                    },
                    { status: 400 },
                );
            }
            authorizedAmount = kit.price;
        } catch (e) {
            console.error('create-order pricing check:', e);
            return NextResponse.json({ error: 'Could not verify kit price' }, { status: 500 });
        }

        const creds = getRazorpayCredentials();

        if (!creds) {
            console.warn('Razorpay keys missing for current RAZORPAY_MODE - using MOCK mode');
            // Mock mode for development
            const mockOrderId = `order_mock_${Date.now()}`;

            // Create local order record
            await prisma.order.create({
                data: {
                    userId: session.userId,
                    amount: authorizedAmount,
                    currency: currency,
                    status: 'pending',
                    paymentGateway: 'razorpay',
                    orderId: mockOrderId,
                },
            });

            return NextResponse.json({
                orderId: mockOrderId,
                amount: authorizedAmount,
                currency: currency,
                key: 'mock_key',
                isMock: true,
            });
        }

        const razorpay = new Razorpay({
            key_id: creds.keyId,
            key_secret: creds.keySecret,
        });

        const options = {
            amount: Math.round(authorizedAmount * 100), // convert to paise
            currency,
            receipt: `receipt_${Date.now()}`,
        };

        const order = await razorpay.orders.create(options);

        // Save order to DB
        await prisma.order.create({
            data: {
                userId: session.userId,
                amount: authorizedAmount,
                currency: currency,
                status: 'pending',
                paymentGateway: 'razorpay',
                orderId: order.id,
            },
        });

        return NextResponse.json({
            orderId: order.id,
            amount: authorizedAmount,
            currency: currency,
            key: creds.keyId,
            isMock: false,
        });

    } catch (error) {
        console.error('Error creating payment order:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

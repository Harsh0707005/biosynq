import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import Razorpay from 'razorpay';
import { getCurrentKitPricing } from '@/lib/pricing/getCurrentKitPricing';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';
import { calculateDynamicPricing } from '@/lib/pricing/dynamicPricing';

const AMOUNT_TOLERANCE_INR = 5; // slightly wider tolerance for rounding with optional selections

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { amount, currency = 'INR', selectedOptionalSkuCodes } = await req.json();
        const requested = Number(amount);
        if (!Number.isFinite(requested) || requested <= 0) {
            return NextResponse.json({ error: 'Invalid amount' }, { status: 400 });
        }

        let authorizedAmount = requested;
        try {
            // If the user made optional selections, recalculate price from those exact SKUs
            if (Array.isArray(selectedOptionalSkuCodes)) {
                const ipd = await prisma.iPD.findFirst({
                    where: { userId: session.userId, state: 'DOCTOR_APPROVED' },
                    orderBy: { version: 'desc' },
                    select: { clinicalEvaluation: true },
                });
                const ce = (ipd?.clinicalEvaluation ?? {}) as Record<string, any>;
                const stack = ce.stack;
                if (!stack || !Array.isArray(stack.mandatory)) {
                    return NextResponse.json({ error: 'No approved stack found' }, { status: 400 });
                }
                const mandatory: any[] = stack.mandatory;
                const allOptional: any[] = Array.isArray(stack.optional) ? stack.optional : [];
                const selectedOptional = allOptional.filter((item) =>
                    selectedOptionalSkuCodes.includes(item.skuCode),
                );
                const result = calculateDynamicPricing([...mandatory, ...selectedOptional]);
                authorizedAmount = result.finalMRP;
            } else {
                // No optional selection provided — fall back to full stack pricing
                const kit = await getCurrentKitPricing(session.userId);
                if (!kit.price || kit.price <= 0) {
                    return NextResponse.json(
                        { error: 'Kit pricing is not available for your account yet.' },
                        { status: 400 },
                    );
                }
                authorizedAmount = kit.price;
            }

            if (Math.abs(requested - authorizedAmount) > AMOUNT_TOLERANCE_INR) {
                return NextResponse.json(
                    {
                        error: 'Amount does not match your personalized kit price. Please refresh and try again.',
                        expectedAmount: authorizedAmount,
                    },
                    { status: 400 },
                );
            }
            authorizedAmount = Math.round(authorizedAmount * 100) / 100;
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

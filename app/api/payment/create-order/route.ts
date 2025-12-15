import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import Razorpay from 'razorpay';

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { amount, currency = 'INR' } = await req.json();

        // Check if keys are available
        if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
            console.warn('Razorpay keys missing - using MOCK mode');
            // Mock mode for development
            const mockOrderId = `order_mock_${Date.now()}`;

            // Create local order record
            await prisma.order.create({
                data: {
                    userId: session.userId,
                    amount: amount,
                    currency: currency,
                    status: 'pending',
                    paymentGateway: 'razorpay',
                    orderId: mockOrderId,
                },
            });

            return NextResponse.json({
                orderId: mockOrderId,
                amount: amount,
                currency: currency,
                key: 'mock_key',
                isMock: true,
            });
        }

        // Initialize Razorpay
        const razorpay = new Razorpay({
            key_id: process.env.RAZORPAY_KEY_ID,
            key_secret: process.env.RAZORPAY_KEY_SECRET,
        });

        const options = {
            amount: Math.round(amount * 100), // convert to paise
            currency,
            receipt: `receipt_${Date.now()}`,
        };

        const order = await razorpay.orders.create(options);

        // Save order to DB
        await prisma.order.create({
            data: {
                userId: session.userId,
                amount: amount,
                currency: currency,
                status: 'pending',
                paymentGateway: 'razorpay',
                orderId: order.id,
            },
        });

        return NextResponse.json({
            orderId: order.id,
            amount: amount,
            currency: currency,
            key: process.env.RAZORPAY_KEY_ID,
            isMock: false,
        });

    } catch (error) {
        console.error('Error creating payment order:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import crypto from 'crypto';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { orderId, paymentId, signature, isMock } = await req.json();

        if (isMock) {
            // Mock verification always succeeds
            try {
                await prisma.order.update({
                    where: { orderId: orderId },
                    data: {
                        status: 'completed',
                        paymentId: paymentId || 'mock_payment_id',
                    },
                });
            } catch (e) {
                // Try creating if update fails
                try {
                    await prisma.order.create({
                        data: {
                            userId: session.userId,
                            orderId: orderId,
                            amount: 2999, // Default for bypass
                            currency: 'INR',
                            status: 'completed',
                            paymentGateway: 'mock',
                            paymentId: paymentId || 'mock_payment_id',
                        },
                    });
                } catch (createError) {
                    console.error('Bypass DB create failed (ignoring for dev mode):', createError);
                    // Fail-open for dev bypass: allow success even if DB fails
                }
            }
            return NextResponse.json({ success: true });
        }

        const creds = getRazorpayCredentials();
        if (!creds) {
            return NextResponse.json(
                { error: 'Payment verification is not configured for the current Razorpay mode.' },
                { status: 503 },
            );
        }

        const text = orderId + '|' + paymentId;
        const generated_signature = crypto
            .createHmac('sha256', creds.keySecret)
            .update(text)
            .digest('hex');

        if (generated_signature === signature) {
            await prisma.order.update({
                where: { orderId: orderId },
                data: {
                    status: 'completed',
                    paymentId: paymentId,
                },
            });

            // Send confirmation WhatsApp
            try {
                const user = await prisma.user.findUnique({ where: { id: session.userId } });
                if (user?.phoneNumber) {
                    const { sendWhatsAppMessage } = await import('@/lib/whatsapp/sendWhatsapp');
                    await sendWhatsAppMessage(
                        user.phoneNumber,
                        'order_confirmation',
                        [user.name, orderId]
                    );
                }
            } catch (err) {
                console.error('Failed to send WhatsApp:', err);
                // Don't fail the request if notification fails
            }

            return NextResponse.json({ success: true });
        } else {
            await prisma.order.update({
                where: { orderId: orderId },
                data: { status: 'failed' },
            });

            return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
        }

    } catch (error) {
        console.error('Error verifying payment:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

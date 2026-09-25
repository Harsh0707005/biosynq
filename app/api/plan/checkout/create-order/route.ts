import { NextRequest, NextResponse } from 'next/server';
import Razorpay from 'razorpay';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';
import { expirePendingCheckoutOrders } from '@/lib/payment/promoCodes';
import {
    type PlanBloodOption,
    resolvePlanCheckoutAmount,
} from '@/lib/plan/pricing';

function parseBloodOption(raw: unknown): PlanBloodOption | null {
    if (raw === 'thyrocare' || raw === 'upload') return raw;
    return null;
}

/**
 * Flat introductory package checkout (pre-IPD).
 * ₹2,000 for everyone. Blood work is included whether they book collection or upload a
 * report, so bloodOption only records how markers will be collected.
 * Does not touch personalized kit / IPD pricing.
 */
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json().catch(() => ({}));
        const bloodOption = parseBloodOption(body?.bloodOption);
        if (!bloodOption) {
            return NextResponse.json(
                { error: 'bloodOption must be thyrocare or upload' },
                { status: 400 },
            );
        }

        const collectionWindow =
            typeof body?.collectionWindow === 'string' ? body.collectionWindow.trim() : null;

        const { packageAmount, bloodAmount, totalAmount } =
            resolvePlanCheckoutAmount(bloodOption);

        const requested = Number(body?.amount);
        if (Number.isFinite(requested) && Math.abs(requested - totalAmount) > 0.5) {
            return NextResponse.json(
                {
                    error: 'Amount does not match flat package pricing.',
                    code: 'AMOUNT_MISMATCH',
                    expectedAmount: totalAmount,
                },
                { status: 400 },
            );
        }

        const currency = typeof body?.currency === 'string' ? body.currency : 'INR';

        const snapshot = {
            checkoutKind: 'flat_package',
            bloodOption,
            packageAmount,
            bloodAmount,
            totalAmount,
            collectionWindow: bloodOption === 'thyrocare' ? collectionWindow : null,
            label: 'Introductory flat package (pre-IPD)',
        } as const;

        await expirePendingCheckoutOrders(session.userId);

        const orderData = {
            userId: session.userId,
            amount: totalAmount,
            currency,
            status: 'pending',
            paymentGateway: 'razorpay',
            originalAmount: totalAmount,
            discountAmount: 0,
            paidStackSnapshot: snapshot as unknown as Prisma.InputJsonValue,
            opsNotes: `flat_package|${bloodOption}|₹${totalAmount}`,
        };

        const creds = getRazorpayCredentials();
        if (!creds) {
            const mockOrderId = `order_plan_mock_${Date.now()}`;
            await prisma.order.create({
                data: {
                    ...orderData,
                    orderId: mockOrderId,
                },
            });
            return NextResponse.json({
                orderId: mockOrderId,
                amount: totalAmount,
                currency,
                key: 'mock_key',
                isMock: true,
                bloodOption,
                packageAmount,
                bloodAmount,
                originalAmount: totalAmount,
            });
        }

        const razorpay = new Razorpay({
            key_id: creds.keyId,
            key_secret: creds.keySecret,
        });

        const order = await razorpay.orders.create({
            amount: Math.round(totalAmount * 100),
            currency,
            receipt: `plan_pkg_${Date.now()}`,
            notes: {
                flow: 'flat_package',
                bloodOption,
                userId: session.userId,
            },
        });

        await prisma.order.create({
            data: {
                ...orderData,
                orderId: order.id,
            },
        });

        return NextResponse.json({
            orderId: order.id,
            amount: totalAmount,
            currency,
            key: creds.keyId,
            isMock: false,
            bloodOption,
            packageAmount,
            bloodAmount,
            originalAmount: totalAmount,
        });
    } catch (error) {
        console.error('[plan/checkout/create-order]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

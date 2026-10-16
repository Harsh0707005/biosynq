import { NextRequest, NextResponse, after } from 'next/server';
import Razorpay from 'razorpay';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';
import {
    applyPromoCodeToAmount,
    consumePromoCode,
    expirePendingCheckoutOrders,
} from '@/lib/payment/promoCodes';
import { withUvOrderId } from '@/lib/payment/uvOrderId';
import { finalizePaidOrderExtras } from '@/lib/payment/persistPaidOrder';
import { notifyUserOrderStatusEmail } from '@/lib/email/orderLifecycleEmails';
import { notifyAdminsOrderEnteredOps } from '@/lib/ops/notifyAdminsOrderEnteredOps';
import { PACKAGE_CHECKOUT_PAID_KIT_COUNT } from '@/lib/payment/promoEligibility';
import {
    type PlanBloodOption,
    resolvePlanCheckoutAmount,
} from '@/lib/plan/pricing';
import { UNPAID_ORDER_STATUSES } from '@/lib/plan/bloodStep';
import { validatePlanContactDetails } from '@/lib/plan/contactDetails';
import { reportPurchaseToMeta } from '@/lib/analytics/metaCapi';
import { cleanMetaCookie } from '@/lib/analytics/fbCookies';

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

        // Paying twice for the same package is never what someone meant. One person did start a
        // second ₹2,999 checkout minutes after their first went through, so the server refuses
        // it rather than relying on the page to keep them away.
        const alreadyPaid = await prisma.order.findFirst({
            where: { userId: session.userId, status: { notIn: UNPAID_ORDER_STATUSES } },
            select: { id: true },
        });
        if (alreadyPaid) {
            return NextResponse.json(
                {
                    error: 'Your package is already paid for. Open your blood-work page to carry on.',
                    code: 'ALREADY_PAID',
                },
                { status: 409 },
            );
        }

        // Email and address are collected on the plan page before payment: the order confirmation
        // has nowhere to go without the first, and the blood collection starts from the second.
        const contact = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { email: true, addressLine: true, addressCity: true, addressState: true, addressPincode: true },
        });
        const missingContact = validatePlanContactDetails({
            email: contact?.email ?? '',
            address: contact?.addressLine ?? '',
            city: contact?.addressCity ?? '',
            state: contact?.addressState ?? '',
            pincode: contact?.addressPincode ?? '',
        });
        if (missingContact) {
            return NextResponse.json({ error: missingContact, code: 'DETAILS_REQUIRED' }, { status: 400 });
        }

        const collectionWindow =
            typeof body?.collectionWindow === 'string' ? body.collectionWindow.trim() : null;

        const { packageAmount, bloodAmount, totalAmount } =
            resolvePlanCheckoutAmount(bloodOption);

        // The client quotes the list price; a promo is applied here, where it cannot be edited.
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

        let promo = null;
        try {
            promo = await applyPromoCodeToAmount(totalAmount, body?.promoCode, {
                paidKitCount: PACKAGE_CHECKOUT_PAID_KIT_COUNT,
            });
        } catch (promoError) {
            return NextResponse.json(
                {
                    error: promoError instanceof Error ? promoError.message : 'That promo code could not be applied.',
                    code: 'PROMO_INVALID',
                },
                { status: 400 },
            );
        }

        // What is actually charged, once a promo has had its say.
        const chargeAmount = promo ? promo.finalAmount : totalAmount;

        const currency = typeof body?.currency === 'string' ? body.currency : 'INR';

        const snapshot = {
            checkoutKind: 'flat_package',
            bloodOption,
            packageAmount,
            bloodAmount,
            totalAmount,
            collectionWindow: bloodOption === 'thyrocare' ? collectionWindow : null,
            label: 'Introductory flat package (pre-IPD)',
            promoCode: promo?.code ?? null,
            promoDiscount: promo?.discountAmount ?? 0,
            chargeAmount,
        } as const;

        await expirePendingCheckoutOrders(session.userId);

        const orderData = {
            userId: session.userId,
            amount: chargeAmount,
            currency,
            status: 'pending',
            paymentGateway: 'razorpay',
            originalAmount: totalAmount,
            discountAmount: promo?.discountAmount ?? 0,
            promoCodeId: promo?.promoCodeId ?? null,
            paidStackSnapshot: snapshot as unknown as Prisma.InputJsonValue,
            fbp: cleanMetaCookie(body?.fbp),
            fbc: cleanMetaCookie(body?.fbc),
            opsNotes: promo
                ? `flat_package|${bloodOption}|₹${chargeAmount} (${promo.code} −₹${promo.discountAmount})`
                : `flat_package|${bloodOption}|₹${chargeAmount}`,
        };

        // A code that covers the whole price leaves nothing to charge, and Razorpay refuses
        // any order under ₹1. There is no payment to take, so the order is simply created paid.
        if (chargeAmount < 1) {
            const order = await withUvOrderId((uvOrderId) =>
                prisma.order.create({
                    data: {
                        ...orderData,
                        orderId: `order_plan_free_${Date.now()}`,
                        uvOrderId,
                        amount: 0,
                        status: 'NEW',
                        paymentGateway: 'promo_free',
                    },
                    select: {
                        id: true,
                        uvOrderId: true,
                        amount: true,
                        currency: true,
                        shippingAddress: true,
                    },
                }),
            );

            if (promo) {
                // Nothing else will mark it used: there is no payment to verify afterwards.
                await consumePromoCode(promo.promoCodeId);
            }
            await finalizePaidOrderExtras(session.userId, order.id);

            // A free order never reaches Razorpay or the verify step, so its sale is reported here.
            const freeClient = {
                ip: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
                userAgent: req.headers.get('user-agent'),
            };
            after(() => reportPurchaseToMeta(order.id, { client: freeClient }).then(() => undefined));

            after(async () => {
                await Promise.allSettled([
                    notifyUserOrderStatusEmail({
                        userId: session.userId,
                        status: 'NEW',
                        orderId: order.id,
                        uvOrderId: order.uvOrderId,
                        amount: order.amount,
                        currency: order.currency,
                        shippingAddress: order.shippingAddress,
                    }),
                    notifyAdminsOrderEnteredOps({
                        userId: session.userId,
                        orderId: order.id,
                        uvOrderId: order.uvOrderId,
                        amount: order.amount,
                        currency: order.currency,
                    }),
                ]);
            });

            return NextResponse.json({
                free: true,
                orderId: order.id,
                amount: 0,
                currency,
                bloodOption,
                packageAmount,
                bloodAmount,
                originalAmount: totalAmount,
                promo,
            });
        }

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
                amount: chargeAmount,
                currency,
                key: 'mock_key',
                isMock: true,
                bloodOption,
                packageAmount,
                bloodAmount,
                originalAmount: totalAmount,
                promo,
            });
        }

        const razorpay = new Razorpay({
            key_id: creds.keyId,
            key_secret: creds.keySecret,
        });

        const order = await razorpay.orders.create({
            amount: Math.round(chargeAmount * 100),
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
            amount: chargeAmount,
            currency,
            key: creds.keyId,
            isMock: false,
            bloodOption,
            packageAmount,
            bloodAmount,
            originalAmount: totalAmount,
            promo,
        });
    } catch (error) {
        console.error('[plan/checkout/create-order]', error);

        // Razorpay rejects some orders with a reason worth repeating rather than hiding behind
        // "Internal Server Error", which is what someone applying a promo code saw.
        const rejection = error as { statusCode?: number; error?: { description?: string } };
        if (rejection?.statusCode === 400 && rejection.error?.description) {
            return NextResponse.json(
                { error: rejection.error.description, code: 'GATEWAY_REJECTED' },
                { status: 400 },
            );
        }

        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

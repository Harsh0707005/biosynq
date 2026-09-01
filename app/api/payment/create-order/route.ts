import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import Razorpay from 'razorpay';
import { getCurrentKitPricing } from '@/lib/pricing/getCurrentKitPricing';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';
import type { DynamicStackItem } from '@/lib/pricing/dynamicPricing';
import { applyPromoCodeToAmount } from '@/lib/payment/promoCodes';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import { buildPaidStackSnapshotForCheckout } from '@/lib/payment/persistPaidOrder';
import { computeKitCheckoutTotals } from '@/lib/pricing/kitCheckoutPricing';
import { countPaidKitOrders, getFoundersDiscountAmount } from '@/lib/payment/foundersDiscount';
import { isMonth2ReviewEligible } from '@/lib/payment/month2Eligibility';
import {
    getDeliveryBoxDiscountAmount,
    parseIncludeDeliveryBox,
} from '@/lib/payment/deliveryBox';
import type { Prisma } from '@prisma/client';

const AMOUNT_TOLERANCE_INR = 5; // slightly wider tolerance for rounding with optional selections

function isDynamicStackItem(value: unknown): value is DynamicStackItem {
    if (!value || typeof value !== 'object') {
        return false;
    }
    const item = value as Record<string, unknown>;
    return typeof item.skuCode === 'string' && typeof item.name === 'string';
}

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        await ensureSkuMasterLoaded();
        const skuMaster = getSkuMaster();

        const {
            amount,
            currency = 'INR',
            selectedOptionalSkuCodes,
            promoCode,
            includeDeliveryBox: includeDeliveryBoxRaw,
            email,
            shippingName,
            shippingPhone,
            shippingAddress,
            shippingCity,
            shippingState,
            shippingPincode,
        } = await req.json();
        const includeDeliveryBox = parseIncludeDeliveryBox(includeDeliveryBoxRaw);
        const deliveryBoxDiscountAmount = getDeliveryBoxDiscountAmount(includeDeliveryBox);
        const requested = Number(amount);
        if (!Number.isFinite(requested) || requested <= 0) {
            return NextResponse.json({ error: 'Invalid amount' }, { status: 400 });
        }

        // Checkout details (email/shipping) are required by the Review & Pay UI before it
        // ever calls this endpoint, but stay optional here since the simpler kit-payment
        // button (no IPD stack yet) also creates orders through this same route without them.
        const trimmedEmail = typeof email === 'string' ? email.trim() : '';
        const trimmedShippingName = typeof shippingName === 'string' ? shippingName.trim() : '';
        const trimmedShippingPhone = typeof shippingPhone === 'string' ? shippingPhone.trim() : '';
        const trimmedShippingAddress = typeof shippingAddress === 'string' ? shippingAddress.trim() : '';
        const trimmedShippingCity = typeof shippingCity === 'string' ? shippingCity.trim() : '';
        const trimmedShippingState = typeof shippingState === 'string' ? shippingState.trim() : '';
        const trimmedShippingPincode = typeof shippingPincode === 'string' ? shippingPincode.trim() : '';

        if (trimmedEmail) {
            await prisma.user.update({
                where: { id: session.userId },
                data: { email: trimmedEmail },
            });
        }

        let authorizedAmount = requested;
        let foundersDiscountAmount = 0;
        const paidKitCount = await countPaidKitOrders(session.userId);
        if (paidKitCount === 1) {
            const day1 = await prisma.user.findUnique({
                where: { id: session.userId },
                select: {
                    day1StartDate: true,
                    orders: { select: { day1ConfirmedAt: true } },
                },
            });
            if (
                !isMonth2ReviewEligible({
                    paidKitCount,
                    day1ConfirmedAts: (day1?.orders ?? []).map((o) => o.day1ConfirmedAt),
                    day1StartDate: day1?.day1StartDate ?? null,
                })
            ) {
                return NextResponse.json(
                    {
                        error: 'Month 2 checkout opens 25 days after you confirm Day 1 of your current cycle.',
                    },
                    { status: 400 },
                );
            }
        }
        try {
            // If the user made optional selections, recalculate price from those exact SKUs
            if (Array.isArray(selectedOptionalSkuCodes)) {
                const RELEASED_STATES = ['ACTIVE_CYCLE', 'REVIEW_WINDOW', 'PAUSED', 'TERMINATED'];
                const allIpds = await prisma.iPD.findMany({
                    where: { userId: session.userId },
                    orderBy: { version: 'desc' },
                    take: 10,
                    select: { clinicalEvaluation: true, foundersDiscount: true, state: true, pricing: true },
                });
                const ipd =
                    allIpds.find((i) => i.state === 'ADMIN_APPROVED') ||
                    allIpds.find((i) => RELEASED_STATES.includes(i.state)) ||
                    allIpds[0] ||
                    null;
                const ce = (ipd?.clinicalEvaluation ?? {}) as Record<string, unknown>;
                const stack = (ce.stack ?? {}) as Record<string, unknown>;
                if (!Array.isArray(stack.mandatory)) {
                    return NextResponse.json({ error: 'No approved stack found' }, { status: 400 });
                }
                const mandatory = (stack.mandatory as unknown[]).filter(isDynamicStackItem);
                const allOptional = (Array.isArray(stack.optional) ? stack.optional : []).filter(isDynamicStackItem);

                // Use the pricing config + finalMRP stored in the IPD so the authorized amount
                // is computed with the exact same anchor/formula as the preview-price surface.
                const storedP = (ipd as any)?.pricing as Record<string, any> | null;
                const storedConfig = (storedP?.pricingConfig ?? undefined) as Parameters<typeof computeKitCheckoutTotals>[5];
                const storedFinalMRP: number | null =
                    typeof storedP?.finalMRP === 'number' && storedP.finalMRP > 0
                        ? storedP.finalMRP
                        : typeof storedP?.price === 'number' && storedP.price > 0
                          ? storedP.price
                          : null;

                const totals = computeKitCheckoutTotals(
                    mandatory,
                    allOptional,
                    selectedOptionalSkuCodes.map((c: unknown) => String(c)),
                    skuMaster,
                    storedFinalMRP,
                    storedConfig,
                );

                authorizedAmount = Math.round(totals.preDiscountTotal);
                foundersDiscountAmount = getFoundersDiscountAmount(
                    Boolean(ipd?.foundersDiscount),
                    paidKitCount,
                );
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
                        code: 'AMOUNT_MISMATCH',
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

        let appliedPromo = null;
        try {
            appliedPromo = await applyPromoCodeToAmount(authorizedAmount, promoCode, { consume: true });
        } catch (promoError) {
            return NextResponse.json(
                { error: promoError instanceof Error ? promoError.message : 'Invalid promo code.' },
                { status: 400 },
            );
        }
        const payableAmount = Math.max(
            0,
            (appliedPromo?.finalAmount ?? authorizedAmount) -
                foundersDiscountAmount -
                deliveryBoxDiscountAmount,
        );

        const paidStackSnapshot = await buildPaidStackSnapshotForCheckout(
            session.userId,
            Array.isArray(selectedOptionalSkuCodes) ? selectedOptionalSkuCodes : [],
        );
        const snapshotJson = paidStackSnapshot
            ? (paidStackSnapshot as unknown as Prisma.InputJsonValue)
            : undefined;

        const shippingFields = {
            shippingName: trimmedShippingName || undefined,
            shippingPhone: trimmedShippingPhone || undefined,
            shippingAddress: trimmedShippingAddress || undefined,
            shippingCity: trimmedShippingCity || undefined,
            shippingState: trimmedShippingState || undefined,
            shippingPincode: trimmedShippingPincode || undefined,
        };

        const creds = getRazorpayCredentials();

        if (!creds) {
            console.warn('Razorpay keys missing for current RAZORPAY_MODE - using MOCK mode');
            const mockOrderId = `order_mock_${Date.now()}`;
            await prisma.order.create({
                data: {
                    userId: session.userId,
                    amount: payableAmount,
                    currency: currency,
                    status: 'pending',
                    paymentGateway: 'razorpay',
                    orderId: mockOrderId,
                    originalAmount: authorizedAmount,
                    discountAmount:
                        (appliedPromo?.discountAmount ?? 0) +
                        foundersDiscountAmount +
                        deliveryBoxDiscountAmount,
                    promoCodeId: appliedPromo?.promoCodeId,
                    promoCode: appliedPromo?.code,
                    paidStackSnapshot: snapshotJson,
                    includeDeliveryBox,
                    ...shippingFields,
                },
            });
            return NextResponse.json({
                orderId: mockOrderId,
                amount: payableAmount,
                currency: currency,
                key: 'mock_key',
                isMock: true,
                discountAmount: appliedPromo?.discountAmount ?? 0,
                foundersDiscountAmount,
                deliveryBoxDiscountAmount,
                originalAmount: authorizedAmount,
                promoCode: appliedPromo?.code ?? null,
            });
        }

        const razorpay = new Razorpay({
            key_id: creds.keyId,
            key_secret: creds.keySecret,
        });

        const options = {
            amount: Math.round(payableAmount * 100),
            currency,
            receipt: `receipt_${Date.now()}`,
        };

        const order = await razorpay.orders.create(options);

        // Save order to DB (uvOrderId assigned on payment confirmation, not here)
        await prisma.order.create({
            data: {
                userId: session.userId,
                amount: payableAmount,
                currency: currency,
                status: 'pending',
                paymentGateway: 'razorpay',
                orderId: order.id,
                originalAmount: authorizedAmount,
                discountAmount:
                    (appliedPromo?.discountAmount ?? 0) +
                    foundersDiscountAmount +
                    deliveryBoxDiscountAmount,
                promoCodeId: appliedPromo?.promoCodeId,
                promoCode: appliedPromo?.code,
                paidStackSnapshot: snapshotJson,
                includeDeliveryBox,
                ...shippingFields,
            },
        });

        return NextResponse.json({
            orderId: order.id,
            amount: payableAmount,
            currency: currency,
            key: creds.keyId,
            isMock: false,
            discountAmount: appliedPromo?.discountAmount ?? 0,
            foundersDiscountAmount,
            deliveryBoxDiscountAmount,
            originalAmount: authorizedAmount,
            promoCode: appliedPromo?.code ?? null,
        });

    } catch (error) {
        console.error('Error creating payment order:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

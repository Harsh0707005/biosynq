import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import Razorpay from 'razorpay';
import { getCurrentKitPricing } from '@/lib/pricing/getCurrentKitPricing';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';
import { applyPromoCodeToAmount, expirePendingCheckoutOrders } from '@/lib/payment/promoCodes';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import { buildPaidStackSnapshotForCheckout } from '@/lib/payment/persistPaidOrder';
import { resolveKitCheckoutAmount } from '@/lib/payment/resolveKitCheckoutAmount';
import { countPaidKitOrders } from '@/lib/payment/foundersDiscount';
import { MONTHLY_KIT_PRICE_INR } from '@/lib/plan/pricing';
import { cleanMetaCookie } from '@/lib/analytics/fbCookies';
import { getRecalibrationState } from '@/lib/recalibration/service';
import type { Prisma } from '@prisma/client';

const AMOUNT_TOLERANCE_INR = 5;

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
            email,
            shippingName,
            shippingPhone,
            shippingAddress,
            shippingCity,
            shippingState,
            shippingPincode,
            fbp,
            fbc,
        } = await req.json();
        const requested = Number(amount);
        if (!Number.isFinite(requested) || requested <= 0) {
            return NextResponse.json({ error: 'Invalid amount' }, { status: 400 });
        }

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
        if (paidKitCount >= 1) {
            // A later month is charged only for the plan rebuilt from that month's check-in, and only
            // once it has been approved and released: never for the previous month's plan again.
            const recalibration = await getRecalibrationState(session.userId);
            if (recalibration.phase !== 'released') {
                return NextResponse.json(
                    {
                        error: `Your Month ${paidKitCount + 1} plan is not ready yet. Complete your check-in and we will let you know once it is.`,
                    },
                    { status: 400 },
                );
            }
        }

        try {
            if (Array.isArray(selectedOptionalSkuCodes)) {
                const resolved = await resolveKitCheckoutAmount({
                    userId: session.userId,
                    selectedOptionalSkuCodes: selectedOptionalSkuCodes.map((c: unknown) => String(c)),
                    skuMaster,
                });
                if (!resolved) {
                    return NextResponse.json({ error: 'No approved stack found' }, { status: 400 });
                }
                authorizedAmount = resolved.authorizedAmount;
                foundersDiscountAmount = resolved.foundersDiscountAmount;
            } else {
                const kit = await getCurrentKitPricing(session.userId);
                if (paidKitCount >= 1) kit.price = MONTHLY_KIT_PRICE_INR;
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
            appliedPromo = await applyPromoCodeToAmount(authorizedAmount, promoCode, {
                paidKitCount,
            });
        } catch (promoError) {
            return NextResponse.json(
                { error: promoError instanceof Error ? promoError.message : 'Invalid promo code.' },
                { status: 400 },
            );
        }

        const payableAmount = Math.max(
            0,
            (appliedPromo?.finalAmount ?? authorizedAmount) - foundersDiscountAmount,
        );

        const paidStackSnapshot = await buildPaidStackSnapshotForCheckout(
            session.userId,
            paidKitCount >= 1 ? [] : Array.isArray(selectedOptionalSkuCodes) ? selectedOptionalSkuCodes : [],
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
            fbp: cleanMetaCookie(fbp) ?? undefined,
            fbc: cleanMetaCookie(fbc) ?? undefined,
        };

        // Abandoned Razorpay attempts stay pending — clear them so promo retries work.
        await expirePendingCheckoutOrders(session.userId);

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
                    discountAmount: (appliedPromo?.discountAmount ?? 0) + foundersDiscountAmount,
                    promoCodeId: appliedPromo?.promoCodeId,
                    promoCode: appliedPromo?.code,
                    paidStackSnapshot: snapshotJson,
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

        await prisma.order.create({
            data: {
                userId: session.userId,
                amount: payableAmount,
                currency: currency,
                status: 'pending',
                paymentGateway: 'razorpay',
                orderId: order.id,
                originalAmount: authorizedAmount,
                discountAmount: (appliedPromo?.discountAmount ?? 0) + foundersDiscountAmount,
                promoCodeId: appliedPromo?.promoCodeId,
                promoCode: appliedPromo?.code,
                paidStackSnapshot: snapshotJson,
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
            originalAmount: authorizedAmount,
            promoCode: appliedPromo?.code ?? null,
        });
    } catch (error) {
        console.error('Error creating payment order:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import Razorpay from 'razorpay';
import { getCurrentKitPricing } from '@/lib/pricing/getCurrentKitPricing';
import { getRazorpayCredentials } from '@/lib/payment/razorpayEnv';
import { calculateDynamicPricing } from '@/lib/pricing/dynamicPricing';
import type { DynamicStackItem } from '@/lib/pricing/dynamicPricing';
import { applyPromoCodeToAmount } from '@/lib/payment/promoCodes';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import { buildPaidStackSnapshotForCheckout } from '@/lib/payment/persistPaidOrder';
import { buildSkuPricingLinesFromStack } from '@/lib/pricing/skuPricingLines';
import type { Prisma } from '@prisma/client';

const AMOUNT_TOLERANCE_INR = 5; // slightly wider tolerance for rounding with optional selections

// Must match /api/payment/preview-price — each selected optional add-on adds its own
// IPD-stored Uveraa amount (COGS-based line price) times this multiplier.
const OPTIONAL_ADDON_MULTIPLIER = 1.6;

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

        const { amount, currency = 'INR', selectedOptionalSkuCodes, promoCode } = await req.json();
        const requested = Number(amount);
        if (!Number.isFinite(requested) || requested <= 0) {
            return NextResponse.json({ error: 'Invalid amount' }, { status: 400 });
        }

        let authorizedAmount = requested;
        let foundersDiscountAmount = 0;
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
                const selectedOptional = allOptional.filter((item) =>
                    selectedOptionalSkuCodes.includes(String(item.skuCode || '')),
                );
                // Use the pricing config stored in the IPD so the authorized amount
                // is computed with the same assumptions as the preview-price surface.
                const storedP = (ipd as any)?.pricing as Record<string, any> | null;
                const storedConfig = (storedP?.pricingConfig ?? undefined) as Parameters<typeof calculateDynamicPricing>[2];
                const storedMandatoryMRP: number | null =
                    typeof storedP?.mandatoryMRP === 'number' && storedP.mandatoryMRP > 0
                        ? storedP.mandatoryMRP : null;
                const baseFinalMRP =
                    storedMandatoryMRP ?? calculateDynamicPricing(mandatory, skuMaster, storedConfig).finalMRP;

                // Each optional add-on's price impact is its own IPD-stored Uveraa (COGS) line
                // amount × the multiplier — flat per item, matching preview-price exactly.
                const skuPricingLines = buildSkuPricingLinesFromStack(mandatory, allOptional, null, skuMaster);
                const optionalLineByCode = new Map(
                    skuPricingLines.filter((l) => l.tier === 'optional').map((l) => [l.skuId, l]),
                );
                let optionalAddonTotal = 0;
                for (const item of selectedOptional) {
                    const line = optionalLineByCode.get(String(item.skuCode || ''));
                    if (line) optionalAddonTotal += line.uveraaAmount * OPTIONAL_ADDON_MULTIPLIER;
                }

                authorizedAmount = Math.round(baseFinalMRP + optionalAddonTotal);
                foundersDiscountAmount = ipd?.foundersDiscount ? 1000 : 0;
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

        let appliedPromo = null;
        try {
            appliedPromo = await applyPromoCodeToAmount(authorizedAmount, promoCode);
        } catch (promoError) {
            return NextResponse.json(
                { error: promoError instanceof Error ? promoError.message : 'Invalid promo code.' },
                { status: 400 },
            );
        }
        const payableAmount = Math.max(0, (appliedPromo?.finalAmount ?? authorizedAmount) - foundersDiscountAmount);

        const paidStackSnapshot = await buildPaidStackSnapshotForCheckout(
            session.userId,
            Array.isArray(selectedOptionalSkuCodes) ? selectedOptionalSkuCodes : [],
        );
        const snapshotJson = paidStackSnapshot
            ? (paidStackSnapshot as unknown as Prisma.InputJsonValue)
            : undefined;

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
                discountAmount: (appliedPromo?.discountAmount ?? 0) + foundersDiscountAmount,
                promoCodeId: appliedPromo?.promoCodeId,
                promoCode: appliedPromo?.code,
                paidStackSnapshot: snapshotJson,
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

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { applyPromoCodeToAmount } from '@/lib/payment/promoCodes';
import { PACKAGE_CHECKOUT_PAID_KIT_COUNT } from '@/lib/payment/promoEligibility';
import { resolvePlanCheckoutAmount, type PlanBloodOption } from '@/lib/plan/pricing';

function parseBloodOption(raw: unknown): PlanBloodOption {
    return raw === 'thyrocare' ? 'thyrocare' : 'upload';
}

/**
 * What a promo code would do to this checkout, before anyone pays.
 *
 * Checking it here and applying it again at create-order means the price shown and the price
 * charged come from the same function, so a code that expires between the two is caught rather
 * than quietly charged at the old total.
 */
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json().catch(() => ({}));
        const { totalAmount } = resolvePlanCheckoutAmount(parseBloodOption(body?.bloodOption));

        const promo = await applyPromoCodeToAmount(totalAmount, body?.promoCode, {
            paidKitCount: PACKAGE_CHECKOUT_PAID_KIT_COUNT,
        });

        if (!promo) {
            return NextResponse.json({ error: 'Enter a promo code first.' }, { status: 400 });
        }

        return NextResponse.json({
            ok: true,
            code: promo.code,
            discountAmount: promo.discountAmount,
            finalAmount: promo.finalAmount,
            listAmount: totalAmount,
        });
    } catch (error) {
        // applyPromoCodeToAmount throws with wording meant for the person reading it.
        const message = error instanceof Error ? error.message : 'That promo code could not be applied.';
        return NextResponse.json({ error: message }, { status: 400 });
    }
}

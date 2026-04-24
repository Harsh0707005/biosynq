import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { getThyrocarePriceInr } from '@/lib/settings/thyrocarePrice';
import { applyPromoCodeToAmount } from '@/lib/payment/promoCodes';

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const currentPriceInr = await getThyrocarePriceInr();
    const body = await req.json().catch(() => ({}));
    const promoCode = typeof body?.promoCode === 'string' ? body.promoCode : '';

    let appliedPromo = null;
    if (promoCode.trim()) {
      try {
        appliedPromo = await applyPromoCodeToAmount(currentPriceInr, promoCode);
      } catch (promoError) {
        return NextResponse.json(
          { error: promoError instanceof Error ? promoError.message : 'Invalid promo code.' },
          { status: 400 },
        );
      }
    }

    return NextResponse.json({
      originalAmount: currentPriceInr,
      amount: appliedPromo?.finalAmount ?? currentPriceInr,
      discountAmount: appliedPromo?.discountAmount ?? 0,
      promoCode: appliedPromo?.code ?? null,
    });
  } catch (error) {
    console.error('Error previewing Thyrocare promo code:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

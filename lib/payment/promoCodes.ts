import { prisma } from '@/lib/prisma/db';

export type AppliedPromo = {
  promoCodeId: string;
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  discountAmount: number;
  finalAmount: number;
};

export async function applyPromoCodeToAmount(
  amount: number,
  promoCodeRaw?: string | null,
  opts?: { consume?: boolean },
): Promise<AppliedPromo | null> {
  const normalizedCode = (promoCodeRaw || '').trim().toUpperCase();
  if (!normalizedCode) return null;

  const promo = await prisma.promoCode.findUnique({
    where: { code: normalizedCode },
    select: {
      id: true,
      code: true,
      type: true,
      value: true,
      isActive: true,
      maxUses: true,
      usedCount: true,
      expiresAt: true,
    },
  });

  if (!promo || !promo.isActive) {
    throw new Error('Invalid or inactive promo code.');
  }

  if (promo.maxUses != null && promo.usedCount >= promo.maxUses) {
    throw new Error('This one-time promo code has already been used.');
  }

  if (promo.expiresAt != null && new Date(promo.expiresAt) <= new Date()) {
    throw new Error('This promo code has expired.');
  }

  if (promo.type !== 'PERCENT' && promo.type !== 'FIXED') {
    throw new Error('Promo code configuration is invalid.');
  }

  let discount = 0;
  if (promo.type === 'PERCENT') {
    if (promo.value <= 0 || promo.value > 100) {
      throw new Error('Promo code configuration is invalid.');
    }
    discount = (amount * promo.value) / 100;
  } else {
    if (promo.value <= 0) {
      throw new Error('Promo code configuration is invalid.');
    }
    discount = promo.value;
  }

  const roundedDiscount = Math.min(amount, Math.round(discount * 100) / 100);
  const finalAmount = Math.max(0, Math.round((amount - roundedDiscount) * 100) / 100);

  if (opts?.consume && promo.maxUses != null) {
    const consumed = await prisma.promoCode.updateMany({
      where: { id: promo.id, maxUses: { not: null }, usedCount: { lt: promo.maxUses } },
      data: { usedCount: { increment: 1 } },
    });
    if (consumed.count !== 1) {
      throw new Error('This one-time promo code has already been used.');
    }
  }

  return {
    promoCodeId: promo.id,
    code: promo.code,
    type: promo.type,
    value: promo.value,
    discountAmount: roundedDiscount,
    finalAmount,
  };
}

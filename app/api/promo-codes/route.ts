import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { countPaidKitOrders } from '@/lib/payment/foundersDiscount';
import { isPromoEligibleForPaidKitCount } from '@/lib/payment/promoEligibility';

export async function GET() {
    const session = await getSession();
    if (!session?.userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const paidKitCount = await countPaidKitOrders(session.userId);

    const promoCodes = await prisma.promoCode.findMany({
        where: { isActive: true, maxUses: null },
        orderBy: { createdAt: 'desc' },
        select: {
            code: true,
            type: true,
            value: true,
            eligibleMonth1: true,
            eligibleMonth2: true,
        },
    });

    const visible = promoCodes.filter((promo) =>
        isPromoEligibleForPaidKitCount(promo.eligibleMonth1, promo.eligibleMonth2, paidKitCount),
    );

    return NextResponse.json({
        promoCodes: visible.map(({ code, type, value }) => ({ code, type, value })),
    });
}

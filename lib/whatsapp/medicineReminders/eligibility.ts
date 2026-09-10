import { prisma } from '@/lib/prisma/db';

/**
 * Supplement-kit orders that are actually delivered (dashboard "Delivered" step).
 * `uvOrderId` excludes blood-test bookings. Status is the real delivered ops/legacy
 * states only — never SHIPPED, ACTIVE, or deliveryDate inference.
 */
export const PAID_DELIVERED_KIT_STATUSES = ['DELIVERED', 'delivered'] as const;

export const paidDeliveredKitOrderWhere = {
    uvOrderId: { not: null },
    status: { in: [...PAID_DELIVERED_KIT_STATUSES] },
};

export async function userHasPaidDeliveredKit(userId: string): Promise<boolean> {
    const found = await prisma.order.findFirst({
        where: { userId, ...paidDeliveredKitOrderWhere },
        select: { id: true },
    });
    return found != null;
}

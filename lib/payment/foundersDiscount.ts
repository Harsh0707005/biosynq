import { prisma } from '@/lib/prisma/db';

export const FOUNDERS_DISCOUNT_INR = 1000;

/** Ops + legacy statuses that count as a paid kit order. */
export const PAID_KIT_ORDER_STATUSES = [
    'NEW',
    'IN_PROCESSING',
    'READY_FOR_PICKUP',
    'SHIPPED',
    'DELIVERED',
    'PRINTED',
    'PACKING',
    'QC_PASSED',
    'INVOICED',
    'ACTIVE',
    'completed',
    'processing',
    'dispatched',
    'delivered',
] as const;

export async function countPaidKitOrders(userId: string): Promise<number> {
    return prisma.order.count({
        where: {
            userId,
            uvOrderId: { not: null },
            status: { in: [...PAID_KIT_ORDER_STATUSES] },
        },
    });
}

/**
 * Founders ₹1000 benefit is Month 1 only — not applied on Month 2+ renewals.
 */
export function getFoundersDiscountAmount(
    ipdHasFoundersDiscount: boolean,
    paidKitCount: number,
): number {
    return ipdHasFoundersDiscount && paidKitCount === 0 ? FOUNDERS_DISCOUNT_INR : 0;
}

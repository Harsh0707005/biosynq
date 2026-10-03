/**
 * Confirming the first kit, now that the ₹2,000 package already paid for it.
 *
 * Before the package flow, a released plan meant "review and pay". The package payment covers
 * the first month's supplements, so what is still missing at that point is not money: it is the
 * person saying yes to what the doctor chose, and telling us where to send it. That is what
 * this records, against the order they already paid.
 */
import { prisma } from '@/lib/prisma/db';

/** Statuses that mean an order was actually paid for, matching the rest of the app. */
const UNPAID_ORDER_STATUSES = ['pending', 'failed', 'created', 'expired'];

export interface KitConfirmationState {
    /** The person has paid for a package and the doctor has released a plan, but not confirmed. */
    required: boolean;
    /** The paid package order the confirmation is recorded against. */
    orderId: string | null;
    confirmedAt: string | null;
    /** Where it is going, once they have told us. */
    shippingAddress: string | null;
}

type Snapshot = {
    checkoutKind?: unknown;
    mandatory?: unknown;
    confirmedAt?: unknown;
};

function readSnapshot(value: unknown): Snapshot | null {
    if (!value || typeof value !== 'object') return null;
    return value as Snapshot;
}

/** The package order from the /plan checkout: the one the first kit is billed to. */
export async function findPackageOrder(userId: string) {
    const orders = await prisma.order.findMany({
        where: { userId, status: { notIn: UNPAID_ORDER_STATUSES } },
        orderBy: { createdAt: 'desc' },
        select: {
            id: true,
            paidStackSnapshot: true,
            shippingAddress: true,
            shippingName: true,
            createdAt: true,
        },
    });

    return (
        orders.find((order) => {
            const snapshot = readSnapshot(order.paidStackSnapshot);
            return snapshot?.checkoutKind === 'flat_package';
        }) ?? null
    );
}

export async function getKitConfirmationState(userId: string): Promise<KitConfirmationState> {
    const order = await findPackageOrder(userId);
    if (!order) {
        return { required: false, orderId: null, confirmedAt: null, shippingAddress: null };
    }

    const snapshot = readSnapshot(order.paidStackSnapshot);
    const confirmedAt = typeof snapshot?.confirmedAt === 'string' ? snapshot.confirmedAt : null;

    // Nothing to confirm until a doctor has released a plan to them.
    const released = await prisma.iPD.findFirst({
        where: { userId, state: { in: ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW'] } },
        select: { id: true },
    });

    return {
        required: Boolean(released) && !confirmedAt,
        orderId: order.id,
        confirmedAt,
        shippingAddress: order.shippingAddress,
    };
}

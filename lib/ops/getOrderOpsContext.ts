import { prisma } from '@/lib/prisma/db';
import type { OpsStackItem } from '@/lib/ops/skuOpsMeta';
import { parsePaidStackSnapshot } from '@/lib/ops/paidStackSnapshot';

const PAID_STATUSES = [
    'NEW',
    'IN_PROCESSING',
    'READY_FOR_PICKUP',
    'SHIPPED',
    'DELIVERED',
    // Legacy / removed intermediate statuses (still count as paid)
    'PRINTED',
    'PACKING',
    'QC_PASSED',
    'INVOICED',
    'ACTIVE',
    'completed',
    'processing',
    'dispatched',
    'delivered',
];

export interface OrderOpsContext {
    order: {
        id: string;
        uvOrderId: string;
        status: string;
        amount: number;
        createdAt: Date;
    };
    user: { id: string; name: string; phoneNumber: string };
    stack: { mandatory: OpsStackItem[]; optional: OpsStackItem[] };
    planMonth: string;
}

function enrichStackItem(item: Record<string, unknown>, tier: 'mandatory' | 'optional'): OpsStackItem {
    return { ...(item as OpsStackItem), tier };
}

export async function getOrderOpsContext(orderId: string): Promise<OrderOpsContext | null> {
    const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
            user: { select: { id: true, name: true, phoneNumber: true, uvPatientId: true } },
        },
    });
    if (!order) return null;

    const paidSnapshot = parsePaidStackSnapshot(order.paidStackSnapshot);
    let mandatory: OpsStackItem[] = [];
    let optional: OpsStackItem[] = [];

    if (paidSnapshot) {
        mandatory = paidSnapshot.mandatory;
        optional = paidSnapshot.optional;
    } else {
        const ipd = await prisma.iPD.findFirst({
            where: { userId: order.userId, state: { in: ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW'] } },
            orderBy: { version: 'desc' },
            select: { clinicalEvaluation: true },
        });

        const ce = (ipd?.clinicalEvaluation ?? {}) as Record<string, unknown>;
        const stackRaw = ce.stack as { mandatory?: unknown[]; optional?: unknown[] } | undefined;

        mandatory = Array.isArray(stackRaw?.mandatory)
            ? (stackRaw.mandatory as Record<string, unknown>[]).map((i) =>
                  enrichStackItem(i, 'mandatory'),
              )
            : [];
        // No paid snapshot means we don't know which optional addons the user selected,
        // so include none rather than showing all optional items from the IPD.
        optional = [];
    }

    const kitOrders = await prisma.order.findMany({
        where: {
            userId: order.userId,
            status: { in: PAID_STATUSES },
        },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
    });
    const monthIndex = kitOrders.findIndex((o) => o.id === order.id);
    const planMonth = `Month ${monthIndex >= 0 ? monthIndex + 1 : 1}`;

    const uvOrderId =
        order.uvOrderId ??
        `UV-ORD-${order.createdAt.toISOString().slice(0, 10).replace(/-/g, '')}-${order.id.slice(-5).toUpperCase()}`;

    return {
        order: {
            id: order.id,
            uvOrderId,
            status: order.status,
            amount: order.amount,
            createdAt: order.createdAt,
        },
        user: order.user,
        stack: { mandatory, optional },
        planMonth,
    };
}

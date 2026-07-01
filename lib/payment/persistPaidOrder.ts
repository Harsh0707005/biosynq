import { Prisma } from '@prisma/client';
import { buildPaidStackFromIpd, type PaidStackSnapshot } from '@/lib/ops/paidStackSnapshot';
import { ensureUvPatientId } from '@/lib/patient/allocateUvPatientId';

export async function buildPaidStackSnapshotForCheckout(
    userId: string,
    selectedOptionalSkuCodes: string[] | undefined,
): Promise<PaidStackSnapshot | null> {
    const codes = Array.isArray(selectedOptionalSkuCodes) ? selectedOptionalSkuCodes : [];
    return buildPaidStackFromIpd(userId, codes);
}

export async function finalizePaidOrderExtras(
    userId: string,
    orderId: string,
    selectedOptionalSkuCodes?: string[],
): Promise<void> {
    const { prisma } = await import('@/lib/prisma/db');

    await ensureUvPatientId(userId);

    // If the order already has a paid snapshot (set at create-order time with the user's
    // exact addon selections), keep it — don't overwrite it with a snapshot built from
    // an incomplete or missing selectedOptionalSkuCodes.
    const existing = await prisma.order.findUnique({
        where: { id: orderId },
        select: { paidStackSnapshot: true },
    });
    if (existing?.paidStackSnapshot) return;

    // No snapshot yet — build one as a fallback (e.g. if create-order failed to store it).
    let snapshot = await buildPaidStackSnapshotForCheckout(userId, selectedOptionalSkuCodes);
    if (!snapshot) {
        snapshot = await buildPaidStackFromIpd(userId, []);
    }

    if (snapshot) {
        await prisma.order.update({
            where: { id: orderId },
            data: {
                paidStackSnapshot: snapshot as unknown as Prisma.InputJsonValue,
            },
        });
    }
}

/** Resolve DB order id from Razorpay order id. */
export async function findOrderDbIdByRazorpayOrderId(razorpayOrderId: string): Promise<string | null> {
    const { prisma } = await import('@/lib/prisma/db');
    const row = await prisma.order.findFirst({
        where: { orderId: razorpayOrderId },
        select: { id: true },
    });
    return row?.id ?? null;
}

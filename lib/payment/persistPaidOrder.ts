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

    let snapshot = await buildPaidStackSnapshotForCheckout(userId, selectedOptionalSkuCodes);
    const existing = await prisma.order.findUnique({
        where: { id: orderId },
        select: { paidStackSnapshot: true },
    });
    if (!snapshot && existing?.paidStackSnapshot) return;

    if (!snapshot) {
        snapshot = await buildPaidStackFromIpd(userId, []);
    }

    await ensureUvPatientId(userId);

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

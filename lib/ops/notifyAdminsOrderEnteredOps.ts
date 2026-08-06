import { prisma } from '@/lib/prisma/db';
import { notifyAdminsNewOpsOrder } from '@/lib/whatsapp/journey/adminMessages';
import { logAppError } from '@/lib/logging/appErrorLog';

/**
 * Fire-and-forget admin alert when an order first enters Ops (has a UV order id).
 */
export async function notifyAdminsOrderEnteredOps(input: {
    userId: string;
    orderId: string;
    uvOrderId: string | null | undefined;
    amount: number;
    currency?: string | null;
}): Promise<void> {
    if (!input.uvOrderId) return;

    try {
        const user = await prisma.user.findUnique({
            where: { id: input.userId },
            select: { name: true, phoneNumber: true, whatsappNumber: true },
        });

        await notifyAdminsNewOpsOrder({
            orderId: input.orderId,
            uvOrderId: input.uvOrderId,
            patientName: user?.name || 'Unknown patient',
            patientPhone: user?.phoneNumber || user?.whatsappNumber || null,
            amount: input.amount,
            currency: input.currency || 'INR',
        });
    } catch (err) {
        logAppError('admin.notify_ops_order_entry', err, {
            orderId: input.orderId,
            uvOrderId: input.uvOrderId,
        });
    }
}

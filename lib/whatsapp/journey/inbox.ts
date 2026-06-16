import { prisma } from '@/lib/prisma/db';

export async function createInboxItem(input: {
    conversationId: string;
    reason: string;
    priority?: 'HIGH' | 'NORMAL';
    slaMinutes?: number | null;
}) {
    return prisma.whatsAppInboxItem.create({
        data: {
            conversationId: input.conversationId,
            reason: input.reason,
            priority: input.priority ?? 'NORMAL',
            slaDeadline: input.slaMinutes ? new Date(Date.now() + input.slaMinutes * 60 * 1000) : null,
        },
    });
}

export async function resolveInboxItem(id: string) {
    return prisma.whatsAppInboxItem.update({
        where: { id },
        data: { status: 'RESOLVED', resolvedAt: new Date() },
    });
}

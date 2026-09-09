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

/**
 * Flag a conversation for a human without stacking duplicates. Used on paths that fire on
 * every inbound message, where createInboxItem would open one item per message.
 */
export async function ensureOpenInboxItem(input: {
    conversationId: string;
    reason: string;
    priority?: 'HIGH' | 'NORMAL';
}) {
    const existing = await prisma.whatsAppInboxItem.findFirst({
        where: { conversationId: input.conversationId, reason: input.reason, status: 'OPEN' },
        select: { id: true },
    });
    if (existing) return existing;
    return createInboxItem(input);
}

export async function resolveInboxItem(id: string) {
    return prisma.whatsAppInboxItem.update({
        where: { id },
        data: { status: 'RESOLVED', resolvedAt: new Date() },
    });
}

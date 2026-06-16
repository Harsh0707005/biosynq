import { prisma } from '@/lib/prisma/db';

/** Records one occurrence of an automation event for a conversation (T1 sent, FAQ matched, etc). */
export async function recordAutomationEvent(
    conversationId: string,
    eventKey: string,
    meta?: Record<string, unknown>
) {
    await prisma.whatsAppAutomationEvent.create({
        data: { conversationId, eventKey, meta: meta as never },
    });
}

/** True if this event key has ever fired for this conversation. */
export async function hasAutomationEventFired(conversationId: string, eventKey: string): Promise<boolean> {
    const row = await prisma.whatsAppAutomationEvent.findFirst({
        where: { conversationId, eventKey },
        select: { id: true },
    });
    return Boolean(row);
}

/** Timestamp of the most recent occurrence of this event key, or null if it never fired. */
export async function lastAutomationEventAt(conversationId: string, eventKey: string): Promise<Date | null> {
    const row = await prisma.whatsAppAutomationEvent.findFirst({
        where: { conversationId, eventKey },
        orderBy: { firedAt: 'desc' },
        select: { firedAt: true },
    });
    return row?.firedAt ?? null;
}

/** Number of occurrences of this event key for this conversation. */
export async function countAutomationEvents(conversationId: string, eventKey: string): Promise<number> {
    return prisma.whatsAppAutomationEvent.count({ where: { conversationId, eventKey } });
}

/** Number of occurrences of this event key within the trailing N days. */
export async function countAutomationEventsInWindow(
    conversationId: string,
    eventKey: string,
    windowDays: number
): Promise<number> {
    const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);
    return prisma.whatsAppAutomationEvent.count({
        where: { conversationId, eventKey, firedAt: { gte: since } },
    });
}

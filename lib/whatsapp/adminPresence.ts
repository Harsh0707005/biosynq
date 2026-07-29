import { prisma } from '@/lib/prisma/db';
import { buildPhoneCandidates } from '@/lib/whatsapp/phone';

/**
 * Durable admin-chat presence: while `automationPausedUntil` is in the future,
 * programmed/automated WhatsApp replies and nudges are suppressed for that conversation.
 * Admin/manual sends must pass `bypassAutomationPause`.
 */

export async function markAdminChatActive(conversationId: string, ttlMs = 20000): Promise<void> {
    const until = new Date(Date.now() + Math.max(5_000, ttlMs));
    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: { automationPausedUntil: until },
    });
}

export async function markAdminChatInactive(conversationId: string): Promise<void> {
    await prisma.whatsAppConversation.updateMany({
        where: { id: conversationId },
        data: { automationPausedUntil: null },
    });
}

export async function isAutomationPausedForConversation(conversationId: string): Promise<boolean> {
    const conv = await prisma.whatsAppConversation.findUnique({
        where: { id: conversationId },
        select: { automationPausedUntil: true },
    });
    return Boolean(conv?.automationPausedUntil && conv.automationPausedUntil.getTime() > Date.now());
}

export async function isAutomationPausedForPhone(phone: string): Promise<boolean> {
    const candidates = buildPhoneCandidates(phone);
    if (candidates.length === 0) return false;

    const conv = await prisma.whatsAppConversation.findFirst({
        where: {
            waPhoneNumber: { in: candidates },
            automationPausedUntil: { gt: new Date() },
        },
        select: { id: true },
    });
    return Boolean(conv);
}

/**
 * True when the most recent successful outbound message was typed by an admin
 * from the WhatsApp chat page — inbound auto-replies should stay silent.
 */
export async function wasLastOutboundFromAdminChat(conversationId: string): Promise<boolean> {
    const lastOutbound = await prisma.whatsAppMessage.findFirst({
        where: {
            conversationId,
            direction: 'OUTBOUND',
            status: { not: 'FAILED' },
        },
        orderBy: { createdAt: 'desc' },
        select: { source: true },
    });
    return lastOutbound?.source === 'ADMIN_CHAT';
}

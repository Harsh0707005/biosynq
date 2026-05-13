import { prisma } from '@/lib/prisma/db';
import { buildPhoneCandidates, normalizePhoneToE164 } from '@/lib/whatsapp/phone';
import { Prisma } from '@prisma/client';
import { publishWhatsAppEvent } from '@/lib/whatsapp/realtime';

type OutboundLogInput = {
    to: string;
    payload: unknown;
    messageType: string;
    messageId?: string;
    contentText?: string;
    templateName?: string;
    templateLanguage?: string;
    mediaUrl?: string;
    status?: 'SENT' | 'FAILED' | 'DELIVERED' | 'READ';
    errorText?: string;
};

type InboundLogInput = {
    from: string;
    payload: unknown;
    messageType?: string;
    messageId?: string;
    contentText?: string;
};

function toPrismaJson(value: unknown): Prisma.InputJsonValue {
    return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}

const DELIVERY_STATUS_PRIORITY: Record<string, number> = {
    FAILED: 0,
    SENT: 1,
    DELIVERED: 2,
    READ: 3,
};

function mergeDeliveryStatus(current: string | null | undefined, incoming: string): string {
    const a = DELIVERY_STATUS_PRIORITY[current || 'SENT'] ?? 1;
    const b = DELIVERY_STATUS_PRIORITY[incoming] ?? 1;
    if (incoming === 'FAILED') return 'FAILED';
    return b >= a ? incoming : current || 'SENT';
}

/**
 * Applies Meta Cloud API message status webhooks (sent / delivered / read / failed)
 * to our outbound rows (matched by WhatsApp message id / wamid).
 */
export async function applyWhatsAppDeliveryStatus(externalMessageId: string, rawStatus: string) {
    if (!externalMessageId?.trim()) return;
    const key = rawStatus.trim().toLowerCase();
    const mapped =
        key === 'sent'
            ? 'SENT'
            : key === 'delivered'
              ? 'DELIVERED'
              : key === 'read'
                ? 'READ'
                : key === 'failed'
                  ? 'FAILED'
                  : null;
    if (!mapped) return;

    try {
        const existing = await prisma.whatsAppMessage.findUnique({
            where: { externalMessageId },
            select: { id: true, conversationId: true, direction: true, status: true },
        });
        if (!existing || existing.direction !== 'OUTBOUND') return;

        const next = mergeDeliveryStatus(existing.status, mapped);
        if (next === existing.status) return;

        await prisma.whatsAppMessage.update({
            where: { externalMessageId },
            data: { status: next },
        });
        publishWhatsAppEvent({
            type: 'message.logged',
            conversationId: existing.conversationId,
            at: new Date().toISOString(),
        });
    } catch (error) {
        console.error('Failed to apply WhatsApp delivery status', { externalMessageId, rawStatus }, error);
    }
}

async function getOrCreateConversationByPhone(phoneInput: string) {
    const normalized = normalizePhoneToE164(phoneInput) || `+${phoneInput.replace(/\D/g, '')}`;
    const waPhoneNumber = normalized === '+' ? phoneInput : normalized;

    const existingConversation = await prisma.whatsAppConversation.findUnique({
        where: { waPhoneNumber },
        select: { id: true, userId: true },
    });
    if (existingConversation) return { waPhoneNumber, ...existingConversation };

    const userCandidates = buildPhoneCandidates(phoneInput);
    const linkedUser = userCandidates.length
        ? await prisma.user.findFirst({
              where: { phoneNumber: { in: userCandidates } },
              select: { id: true },
          })
        : null;

    const conversation = await prisma.whatsAppConversation.create({
        data: {
            waPhoneNumber,
            state: 'completed',
            userId: linkedUser?.id,
        },
        select: { id: true, userId: true },
    });

    return { waPhoneNumber, ...conversation };
}

export async function logInboundWhatsAppMessage(input: InboundLogInput) {
    try {
        const conversation = await getOrCreateConversationByPhone(input.from);
        const uniqueId = input.messageId || `inbound-${conversation.id}-${Date.now()}`;
        await prisma.whatsAppMessage.upsert({
            where: { externalMessageId: uniqueId },
            create: {
                conversationId: conversation.id,
                userId: conversation.userId || null,
                direction: 'INBOUND',
                messageType: input.messageType || 'text',
                contentText: input.contentText || null,
                externalMessageId: uniqueId,
                rawPayload: toPrismaJson(input.payload),
                status: 'SENT',
            },
            update: {},
        });
        publishWhatsAppEvent({
            type: 'message.logged',
            conversationId: conversation.id,
            at: new Date().toISOString(),
        });
    } catch (error) {
        console.error('Failed to log inbound WhatsApp message', error);
    }
}

export async function logOutboundWhatsAppMessage(input: OutboundLogInput) {
    try {
        const conversation = await getOrCreateConversationByPhone(input.to);
        const uniqueFallbackId = input.messageId || `outbound-${conversation.id}-${Date.now()}`;
        const incomingStatus = input.status || 'SENT';
        const existingForMerge = await prisma.whatsAppMessage.findUnique({
            where: { externalMessageId: uniqueFallbackId },
            select: { status: true },
        });
        const mergedStatus = mergeDeliveryStatus(existingForMerge?.status, incomingStatus);

        await prisma.whatsAppMessage.upsert({
            where: { externalMessageId: uniqueFallbackId },
            create: {
                conversationId: conversation.id,
                userId: conversation.userId || null,
                direction: 'OUTBOUND',
                messageType: input.messageType,
                contentText: input.contentText || null,
                templateName: input.templateName || null,
                templateLanguage: input.templateLanguage || null,
                mediaUrl: input.mediaUrl || null,
                externalMessageId: uniqueFallbackId,
                rawPayload: toPrismaJson(input.payload),
                status: incomingStatus,
                errorText: input.errorText || null,
            },
            update: {
                status: mergedStatus,
                errorText: input.errorText || null,
            },
        });
        publishWhatsAppEvent({
            type: 'message.logged',
            conversationId: conversation.id,
            at: new Date().toISOString(),
        });
    } catch (error) {
        console.error('Failed to log outbound WhatsApp message', error);
    }
}

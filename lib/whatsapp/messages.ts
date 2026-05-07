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
    status?: 'SENT' | 'FAILED';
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
                status: input.status || 'SENT',
                errorText: input.errorText || null,
            },
            update: {
                status: input.status || 'SENT',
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

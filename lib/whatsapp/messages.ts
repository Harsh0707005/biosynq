import { logAppError } from '@/lib/logging/appErrorLog';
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

export type WhatsAppDeliveryStatusError = {
    code?: number;
    title?: string;
    message?: string;
    error_data?: { details?: string; messaging_product?: string };
};

export type WhatsAppDeliveryStatusExtras = {
    recipientId?: string;
    errors?: WhatsAppDeliveryStatusError[];
};

function buildDeliveryFailureErrorText(extras?: WhatsAppDeliveryStatusExtras): string | null {
    if (!extras?.errors?.length) return null;
    return JSON.stringify({
        source: 'webhook',
        recipientId: extras.recipientId ?? null,
        errors: extras.errors,
    });
}

function summarizeDeliveryFailure(extras?: WhatsAppDeliveryStatusExtras): string {
    if (!extras?.errors?.length) return 'WhatsApp delivery failed';
    return extras.errors
        .map((e) => {
            const code = e.code != null ? `#${e.code}` : '';
            const text = e.title || e.message || e.error_data?.details || 'Unknown error';
            return `${code} ${text}`.trim();
        })
        .join('; ');
}

/**
 * Applies Meta Cloud API message status webhooks (sent / delivered / read / failed)
 * to our outbound rows (matched by WhatsApp message id / wamid).
 */
export async function applyWhatsAppDeliveryStatus(
    externalMessageId: string,
    rawStatus: string,
    extras?: WhatsAppDeliveryStatusExtras
) {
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
            select: { id: true, conversationId: true, direction: true, status: true, errorText: true },
        });
        if (!existing || existing.direction !== 'OUTBOUND') return;

        const next = mergeDeliveryStatus(existing.status, mapped);
        const failureErrorText = mapped === 'FAILED' ? buildDeliveryFailureErrorText(extras) : null;
        const statusChanged = next !== existing.status;
        const errorTextChanged = Boolean(failureErrorText && failureErrorText !== existing.errorText);

        if (!statusChanged && !errorTextChanged) return;

        if (mapped === 'FAILED') {
            logAppError('whatsapp.delivery_status.failed', new Error(summarizeDeliveryFailure(extras)), {
                externalMessageId,
                recipientId: extras?.recipientId,
                errors: extras?.errors,
            });
        }

        await prisma.whatsAppMessage.update({
            where: { externalMessageId },
            data: {
                ...(statusChanged ? { status: next } : {}),
                ...(failureErrorText ? { errorText: failureErrorText } : {}),
            },
        });
        publishWhatsAppEvent({
            type: 'message.logged',
            conversationId: existing.conversationId,
            at: new Date().toISOString(),
        });
    } catch (error) {
        logAppError('whatsapp.delivery_status', error, { externalMessageId, rawStatus, extras });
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
        logAppError('whatsapp.log_inbound', error);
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
        logAppError('whatsapp.log_outbound', error);
    }
}

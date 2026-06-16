import { prisma } from '@/lib/prisma/db';
import { buildPhoneCandidates, normalizePhoneToE164 } from '@/lib/whatsapp/phone';

/**
 * Shared by inbound/outbound message logging and the journey engine — any code that
 * touches a WhatsApp conversation by phone number should go through this, not duplicate
 * the lookup-or-create logic.
 */
export async function getOrCreateConversationByPhone(
    phoneInput: string,
    options?: { state?: string }
) {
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
            // Ad-hoc lookups (message logging fallback) default to 'completed' — an unknown
            // phone showing up mid-conversation is assumed to already be an engaged user.
            // Fresh leads (waitlist signup) should pass state: 'sales_chat' explicitly.
            state: options?.state ?? 'completed',
            userId: linkedUser?.id,
        },
        select: { id: true, userId: true },
    });

    return { waPhoneNumber, ...conversation };
}

import { prisma } from '@/lib/prisma/db';
import { buildPhoneCandidates, normalizePhoneToE164 } from '@/lib/whatsapp/phone';

export type EnsureConversationOutcome =
    | { ok: true; conversationId: string; waPhoneNumber: string; existed: boolean }
    | { ok: false; error: string };

/**
 * Creates or returns an existing WhatsApp conversation for the given phone.
 * Optionally links/creates a User when a name is provided (same rules as single start-chat).
 */
export async function ensureWhatsAppConversation(rawPhone: string, rawName?: string): Promise<EnsureConversationOutcome> {
    const normalized = normalizePhoneToE164(rawPhone.trim());
    if (!normalized) {
        return { ok: false, error: 'Invalid phone number' };
    }

    const nameTrimmed = rawName?.trim() ?? '';

    const existing = await prisma.whatsAppConversation.findUnique({
        where: { waPhoneNumber: normalized },
        select: { id: true, userId: true },
    });

    if (existing) {
        // Re-link to a user if the conversation was created without one
        if (!existing.userId) {
            const userCandidates = buildPhoneCandidates(rawPhone);
            let linkedUser = userCandidates.length
                ? await prisma.user.findFirst({
                      where: { phoneNumber: { in: userCandidates } },
                      select: { id: true },
                  })
                : null;
            if (!linkedUser && nameTrimmed) {
                linkedUser = await prisma.user.create({
                    data: {
                        name: nameTrimmed,
                        phoneNumber: normalized,
                        whatsappNumber: normalized,
                        hasCompletedOnboarding: false,
                    },
                    select: { id: true },
                });
            }
            if (linkedUser) {
                await prisma.whatsAppConversation.update({
                    where: { id: existing.id },
                    data: { userId: linkedUser.id },
                });
            }
        }
        return { ok: true, conversationId: existing.id, waPhoneNumber: normalized, existed: true };
    }

    const userCandidates = buildPhoneCandidates(rawPhone);
    let linkedUser = userCandidates.length
        ? await prisma.user.findFirst({
              where: { phoneNumber: { in: userCandidates } },
              select: { id: true },
          })
        : null;
    if (!linkedUser && nameTrimmed) {
        const createdUser = await prisma.user.create({
            data: {
                name: nameTrimmed,
                phoneNumber: normalized,
                whatsappNumber: normalized,
                hasCompletedOnboarding: false,
            },
            select: { id: true },
        });
        linkedUser = createdUser;
    }

    const conversation = await prisma.whatsAppConversation.create({
        data: {
            waPhoneNumber: normalized,
            state: 'completed',
            userId: linkedUser?.id || null,
        },
        select: { id: true },
    });

    return { ok: true, conversationId: conversation.id, waPhoneNumber: normalized, existed: false };
}

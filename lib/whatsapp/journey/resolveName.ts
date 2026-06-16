import { prisma } from '@/lib/prisma/db';
import { buildPhoneCandidates } from '@/lib/whatsapp/phone';

/** Best-effort first name for template `{{1}}` substitution — User, then WaitlistUser, then a generic fallback. */
export async function resolveConversationName(conversationId: string, waPhoneNumber: string): Promise<string> {
    const conversation = await prisma.whatsAppConversation.findUnique({
        where: { id: conversationId },
        select: { user: { select: { name: true } } },
    });
    if (conversation?.user?.name) return conversation.user.name;

    // WaitlistUser.phoneNumber is stored as raw digits (e.g. 9714881000), but waPhoneNumber
    // is E164 (+919714881000) — try all candidate formats so the lookup succeeds regardless.
    const candidates = buildPhoneCandidates(waPhoneNumber);
    const waitlistUser = await prisma.waitlistUser.findFirst({
        where: { phoneNumber: { in: candidates } },
        select: { name: true },
    });
    return waitlistUser?.name || 'there';
}

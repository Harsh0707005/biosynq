import { prisma } from '@/lib/prisma/db';

/** Best-effort first name for template `{{1}}` substitution — User, then WaitlistUser, then a generic fallback. */
export async function resolveConversationName(conversationId: string, waPhoneNumber: string): Promise<string> {
    const conversation = await prisma.whatsAppConversation.findUnique({
        where: { id: conversationId },
        select: { user: { select: { name: true } } },
    });
    if (conversation?.user?.name) return conversation.user.name;

    const waitlistUser = await prisma.waitlistUser.findUnique({
        where: { phoneNumber: waPhoneNumber },
        select: { name: true },
    });
    return waitlistUser?.name || 'there';
}

import { prisma } from '@/lib/prisma/db';
import { sendWhatsAppTextMessage } from '@/lib/whatsapp/sendWhatsapp';
import { CTX_AWAITING_WORKOUT_TIME } from '@/lib/whatsapp/medicineReminders/constants';

/** Ask for workout time inside the open 24h customer-care window after opt-in. */
export async function askForWorkoutTime(waPhoneNumber: string, conversationId: string): Promise<void> {
    const conv = await prisma.whatsAppConversation.findUnique({
        where: { id: conversationId },
        select: { context: true },
    });
    const prev = (conv?.context && typeof conv.context === 'object' ? conv.context : {}) as Record<
        string,
        unknown
    >;
    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: { context: { ...prev, [CTX_AWAITING_WORKOUT_TIME]: true } },
    });
    await sendWhatsAppTextMessage(
        waPhoneNumber,
        "Great — reminders are on. 💪\n\nWhat time do you usually work out? (e.g. 6:30 PM or 18:30)\n\nWe'll use that for your During Workout and After Workout reminders.\n\n— Team Uveraa",
        false,
        { messageType: 'medicineReminder' },
    );
}

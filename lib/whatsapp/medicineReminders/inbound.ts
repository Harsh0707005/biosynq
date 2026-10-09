import { prisma } from '@/lib/prisma/db';
import { buildPhoneCandidates } from '@/lib/whatsapp/phone';
import { sendWhatsAppTextMessage } from '@/lib/whatsapp/sendWhatsapp';
import {
    CTX_AWAITING_WORKOUT_TIME,
    OPTIN_BUTTON,
    REMINDER_ACTIVATE_OPTIN_BUTTON,
    medicineByButtonTitle,
    type AdherenceMedicineKey,
} from '@/lib/whatsapp/medicineReminders/constants';
import { askForWorkoutTime } from '@/lib/whatsapp/medicineReminders/messages';
import { recordMissedMedicineFromReply } from '@/lib/whatsapp/medicineReminders/adherence';
import { formatHHMMFriendly, parseWorkoutTimeToHHMM } from '@/lib/time/ist';

type IncomingButtonMessage = {
    interactiveReplyId?: string;
    interactiveReplyTitle?: string;
};

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:medicineReminders:inbound:${tag}]`, JSON.stringify(data ?? {}));

const titleContains = (incoming: IncomingButtonMessage, phrase: string): boolean =>
    (incoming.interactiveReplyTitle ?? '').trim().toLowerCase().includes(phrase.toLowerCase());

const idContains = (incoming: IncomingButtonMessage, phrase: string): boolean =>
    (incoming.interactiveReplyId ?? '').trim().toLowerCase().includes(phrase.toLowerCase());

export async function resolveUserIdForConversation(
    conversationId: string,
    waPhoneNumber: string
): Promise<string | null> {
    const conv = await prisma.whatsAppConversation.findUnique({
        where: { id: conversationId },
        select: { userId: true },
    });
    if (conv?.userId) return conv.userId;

    const candidates = buildPhoneCandidates(waPhoneNumber);
    const user = await prisma.user.findFirst({
        where: {
            OR: [{ phoneNumber: { in: candidates } }, { whatsappNumber: { in: candidates } }],
        },
        select: { id: true },
    });
    if (user) {
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: { userId: user.id },
        });
        return user.id;
    }
    return null;
}

/**
 * Handle Template 1 opt-in buttons and Template 3 medicine quick-replies.
 * Returns true when the message was consumed by medicine-reminder logic.
 */
export async function handleMedicineReminderButton(
    incoming: IncomingButtonMessage,
    conversationId: string,
    waPhoneNumber: string
): Promise<boolean> {
    const title = (incoming.interactiveReplyTitle ?? '').trim();

    // Template 1 — Enable Reminders (+ admin user_reminder_activate_optin "Yes, Activate")
    if (
        titleContains(incoming, 'enable reminder') ||
        titleContains(incoming, OPTIN_BUTTON.ENABLE) ||
        titleContains(incoming, REMINDER_ACTIVATE_OPTIN_BUTTON.YES) ||
        idContains(incoming, 'enable') ||
        idContains(incoming, 'activate')
    ) {
        const userId = await resolveUserIdForConversation(conversationId, waPhoneNumber);
        if (!userId) {
            log('optin_enable_no_user', { conversationId });
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                "Thanks — please make sure you're logged in on the Uveraa dashboard so we can link reminders to your account."
            );
            return true;
        }
        await prisma.user.update({
            where: { id: userId },
            data: {
                remindersEnabled: true,
                whatsappRemindersEnabled: true,
                reminderOptInAt: new Date(),
            },
        });
        log('optin_enabled', { userId, conversationId });
        await askForWorkoutTime(waPhoneNumber, conversationId);
        return true;
    }

    // Template 1 — Not Now (+ admin user_reminder_activate_optin "No, Thanks")
    if (
        titleContains(incoming, 'not now') ||
        titleContains(incoming, OPTIN_BUTTON.NOT_NOW) ||
        titleContains(incoming, REMINDER_ACTIVATE_OPTIN_BUTTON.NO) ||
        idContains(incoming, 'not_now') ||
        idContains(incoming, 'no_thanks')
    ) {
        const userId = await resolveUserIdForConversation(conversationId, waPhoneNumber);
        if (userId) {
            await prisma.user.update({
                where: { id: userId },
                data: {
                    remindersEnabled: false,
                    whatsappRemindersEnabled: false,
                    reminderOptInAt: new Date(),
                },
            });
            log('optin_declined', { userId, conversationId });
        }
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            "No problem — you can always enable reminders later from your Uveraa dashboard.\n\n— Team Uveraa"
        );
        return true;
    }

    // Template 3 — static medicine quick-reply
    const med = medicineByButtonTitle(title);
    if (med) {
        const userId = await resolveUserIdForConversation(conversationId, waPhoneNumber);
        if (!userId) {
            log('adherence_no_user', { conversationId, title });
            return true;
        }
        const { missedKeys } = await recordMissedMedicineFromReply(
            userId,
            med.medicineKey as AdherenceMedicineKey
        );
        const others =
            missedKeys.length === 1
                ? 'If you skipped any others, tap them too. Otherwise you\'re all set — the rest are marked as taken.'
                : `Noted ${missedKeys.length} so far. Tap any other missed ones, or you\'re all set.`;
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            `Got it — ${med.displayName} marked as not taken today.\n\n${others}\n\n— Team Uveraa`
        );
        log('adherence_missed_tap', { userId, medicineKey: med.medicineKey, missedKeys });
        return true;
    }

    return false;
}

/**
 * Handle free-text workout time after opt-in.
 * Returns true when the conversation was awaiting workout time and the reply was handled.
 */
export async function handleWorkoutTimeReply(
    conversationId: string,
    waPhoneNumber: string,
    text: string
): Promise<boolean> {
    const conv = await prisma.whatsAppConversation.findUnique({
        where: { id: conversationId },
        select: { context: true, userId: true },
    });
    const ctx = (conv?.context && typeof conv.context === 'object' ? conv.context : {}) as Record<
        string,
        unknown
    >;
    if (!ctx[CTX_AWAITING_WORKOUT_TIME]) return false;

    const hhmm = parseWorkoutTimeToHHMM(text);
    if (!hhmm) {
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            'Please reply with a time like 6:30 PM or 18:30 so we can schedule your workout reminders.'
        );
        return true;
    }

    const userId = conv?.userId ?? (await resolveUserIdForConversation(conversationId, waPhoneNumber));
    if (!userId) {
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            "Thanks — we couldn't link this chat to your account yet. Please open the Uveraa dashboard once, then reply with your workout time again."
        );
        return true;
    }

    await prisma.user.update({
        where: { id: userId },
        data: { workoutTime: hhmm },
    });

    const { [CTX_AWAITING_WORKOUT_TIME]: _removed, ...rest } = ctx;
    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: { context: rest as object },
    });

    await sendWhatsAppTextMessage(
        waPhoneNumber,
        `Perfect — During Workout reminders set for ${formatHHMMFriendly(hhmm)} IST, and After Workout about 30 minutes later.\n\nYou'll also get reminders for Empty Stomach (8 AM), After Breakfast (10 AM), After Dinner (9 PM), Before Bedtime (10 PM), plus a quick check-in at 10:30 PM.\n\n— Team Uveraa`
    );
    log('workout_time_saved', { userId, conversationId, workoutTime: hhmm });
    return true;
}

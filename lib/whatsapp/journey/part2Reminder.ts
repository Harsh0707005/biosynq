/**
 * Reminding people to finish the second half of the questionnaire.
 *
 * The package flow splits the questionnaire: 60% before payment, 40% once their blood work is
 * arranged. Plenty of people pay, book, and stop there, and the plan cannot be finalised without
 * the rest. This is the nudge, sent over WhatsApp with a button that logs them in and drops them
 * on the question they left (the magic link's smart route reads where they have got to).
 *
 * Meta template: `part2_questionnaire_reminder` (en), UTILITY, body {{1}} = first name, one URL
 * button. Sending is off until PART2_REMINDER_ENABLED=true, so nothing goes out before the
 * template is approved and the copy is signed off.
 */
import { prisma } from '@/lib/prisma/db';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { generateMagicLink } from '@/lib/whatsapp/journey/magicLink';
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { buildStartQuestionnaireButtonComponent } from '@/lib/whatsapp/journey/funnelDestination';
import { getPlanBloodStep } from '@/lib/plan/bloodStep';

export const PART2_REMINDER_TEMPLATE = 'part2_questionnaire_reminder';
export const PART2_REMINDER_EVENT = 'part2_reminder_sent';

/** Give people a day to carry on by themselves before the nudge. */
const MIN_HOURS_AFTER_BLOOD_STEP = 24;

export function isPart2ReminderEnabled(): boolean {
    return process.env.PART2_REMINDER_ENABLED === 'true';
}

function firstName(name?: string | null): string {
    const part = (name || '').trim().split(/\s+/)[0];
    return part || 'there';
}

/** One reminder per person, ever. Returns whether a message went out. */
export async function sendPart2QuestionnaireReminder(userId: string): Promise<boolean> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, phoneNumber: true, hasCompletedQuizPart2: true, hasCompletedQuiz: true },
    });
    if (!user?.phoneNumber || user.hasCompletedQuizPart2 || user.hasCompletedQuiz) return false;

    const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(user.phoneNumber);
    if (await hasAutomationEventFired(conversationId, PART2_REMINDER_EVENT)) return false;

    const token = await generateMagicLink(waPhoneNumber, conversationId);
    const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
        templateName: PART2_REMINDER_TEMPLATE,
        languageCode: 'en',
        components: [
            { type: 'body', parameters: [{ type: 'text', text: firstName(user.name) }] },
            // `?to=smart` resolves to /quiz?part=2 for someone whose blood work is arranged.
            ...buildStartQuestionnaireButtonComponent(token),
        ],
    });
    // A failed send (template still in review, number not reachable) is not recorded, so a later
    // sweep tries again.
    if (!result.success) return false;
    await recordAutomationEvent(conversationId, PART2_REMINDER_EVENT);
    return true;
}

/**
 * Everyone who has paid, arranged their blood work, and not finished the questionnaire.
 * Called from the journey tick; does nothing unless explicitly enabled.
 */
export async function runPart2ReminderSweep(): Promise<{ processed: number; actions: string[] }> {
    if (!isPart2ReminderEnabled()) return { processed: 0, actions: [] };

    const cutoff = new Date(Date.now() - MIN_HOURS_AFTER_BLOOD_STEP * 60 * 60 * 1000);
    const candidates = await prisma.user.findMany({
        where: {
            hasCompletedQuizPart1: true,
            hasCompletedQuizPart2: false,
            hasCompletedQuiz: false,
            bloodReports: { some: { status: { not: 'cancelled' }, createdAt: { lt: cutoff } } },
        },
        select: { id: true },
        take: 200,
    });

    const actions: string[] = [];
    for (const { id } of candidates) {
        try {
            const step = await getPlanBloodStep(id);
            if (!step.paid || !step.ready) continue;
            if (await sendPart2QuestionnaireReminder(id)) actions.push(`part2_reminder:${id.slice(-8)}`);
        } catch (error) {
            console.error('[part2Reminder] failed for', id, error);
        }
    }
    return { processed: candidates.length, actions };
}

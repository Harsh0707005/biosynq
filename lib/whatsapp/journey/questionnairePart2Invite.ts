/**
 * The moment someone finishes the first half (60%) of the questionnaire, invite them to finish the
 * other 40%. The button carries a one-time magic link, so tapping it signs them in and lands them
 * on the next step of their journey (`?to=smart` resolves it when they click: the package page if
 * they have not paid, the blood-work step if it is outstanding, otherwise Part 2 itself).
 *
 * Meta template: `questionnaire_part2_invite` (language: en, category: utility)
 *
 *   Hi {{1}}, your Uveraa assessment is 60% done.
 *
 *   Finish the remaining 40% so our doctors can complete your personalised plan. It takes about
 *   5 minutes, and you pick up exactly where you left off.
 *
 *   Button (URL): "Continue my assessment" → https://uveraa.com/api/auth/whatsapp-link/{{1}}
 */
import { prisma } from '@/lib/prisma/db';
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { generateMagicLink } from '@/lib/whatsapp/journey/magicLink';
import { buildStartQuestionnaireButtonComponent } from '@/lib/whatsapp/journey/funnelDestination';
import { logAppError } from '@/lib/logging/appErrorLog';

export const PART2_INVITE_TEMPLATE = 'questionnaire_part2_invite';
const EVENT_KEY = 'questionnaire_part2_invite_sent';

export async function sendQuestionnairePart2Invite(userId: string): Promise<void> {
    try {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: {
                name: true,
                phoneNumber: true,
                whatsappNumber: true,
                hasCompletedQuiz: true,
                hasCompletedQuizPart2: true,
            },
        });
        if (!user || user.hasCompletedQuiz || user.hasCompletedQuizPart2) return;
        const phone = user.phoneNumber || user.whatsappNumber;
        if (!phone) return;

        const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(phone);
        // Once per person: finishing Part 1 again after an edit must not message them twice.
        if (await hasAutomationEventFired(conversationId, EVENT_KEY)) return;

        const token = await generateMagicLink(waPhoneNumber, conversationId);
        const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
            templateName: PART2_INVITE_TEMPLATE,
            bypassAutomationPause: true,
            components: [
                { type: 'body', parameters: [{ type: 'text', text: user.name?.trim().split(/\s+/)[0] || 'there' }] },
                ...buildStartQuestionnaireButtonComponent(token),
            ],
        });
        if (!result.success) return;
        await recordAutomationEvent(conversationId, EVENT_KEY);
    } catch (err) {
        logAppError('whatsapp.questionnaire_part2_invite', err, { userId });
    }
}

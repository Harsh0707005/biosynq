/**
 * Once someone has finished the first half (60%) of the questionnaire AND their blood work is on the
 * way (a home collection booked, or a report uploaded and accepted: the step that unlocks Part 2),
 * invite them to finish the other 40%. It runs from the 15-minute tick. The button carries a one-time magic link, so tapping it signs them in and lands them
 * on the next step of their journey (`?to=smart` resolves it when they click, and by then Part 2 is open).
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
import { getPlanBloodStep } from '@/lib/plan/bloodStep';
import { inFailureCooldown, recordSendFailure } from '@/lib/whatsapp/journey/sendCooldown';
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
        if (await inFailureCooldown(conversationId, EVENT_KEY)) return;

        const token = await generateMagicLink(waPhoneNumber, conversationId);
        const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
            templateName: PART2_INVITE_TEMPLATE,
            bypassAutomationPause: true,
            components: [
                { type: 'body', parameters: [{ type: 'text', text: user.name?.trim().split(/\s+/)[0] || 'there' }] },
                ...buildStartQuestionnaireButtonComponent(token),
            ],
        });
        if (!result.success) {
            await recordSendFailure(conversationId, EVENT_KEY);
            return;
        }
        await recordAutomationEvent(conversationId, EVENT_KEY);
    } catch (err) {
        logAppError('whatsapp.questionnaire_part2_invite', err, { userId });
    }
}

/** Only blood work touched this recently counts, so turning this on does not message everyone who ever stalled. */
const RECENT_BLOOD_WORK_MS = 3 * 24 * 60 * 60 * 1000;

export async function runQuestionnairePart2Invites(): Promise<{ processed: number; actions: string[] }> {
    const actions: string[] = [];
    const candidates = await prisma.user.findMany({
        where: {
            hasCompletedQuizPart1: true,
            hasCompletedQuizPart2: false,
            hasCompletedQuiz: false,
            bloodReports: { some: { updatedAt: { gte: new Date(Date.now() - RECENT_BLOOD_WORK_MS) } } },
        },
        select: { id: true },
    });
    for (const { id } of candidates) {
        try {
            if (!(await getPlanBloodStep(id)).ready) continue;
            await sendQuestionnairePart2Invite(id);
            actions.push(`part2_invite:${id.slice(-6)}`);
        } catch (err) {
            logAppError('whatsapp.questionnaire_part2_invite.tick', err, { userId: id });
        }
    }
    return { processed: candidates.length, actions };
}

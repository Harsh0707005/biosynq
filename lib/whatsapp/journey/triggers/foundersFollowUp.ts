import { prisma } from '@/lib/prisma/db';
import { hasAutomationEventFired, lastAutomationEventAt } from '@/lib/whatsapp/journey/automationEvents';
import { sendQuestionnaireBloodTest1Nudge } from '@/lib/whatsapp/journey/phase1Messages';
import { logAppError } from '@/lib/logging/appErrorLog';
import { isAutomationPausedForConversation } from '@/lib/whatsapp/adminPresence';

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:tick:founders_followup:${tag}]`, JSON.stringify(data ?? {}));

function hoursSince(d: Date): number {
    return (Date.now() - d.getTime()) / 3_600_000;
}

/**
 * 4h after a founders_video/founders_image_new campaign send (recorded by
 * app/api/admin/whatsapp/send-template/route.ts), nudge with questionnaire_blood_test1
 * if the recipient still hasn't started the questionnaire or uploaded/scheduled blood work.
 */
export async function runFoundersFollowUpTrigger(): Promise<{ processed: number; actions: string[] }> {
    const actions: string[] = [];

    const events = await prisma.whatsAppAutomationEvent.findMany({
        where: { eventKey: 'founders_template_sent' },
        orderBy: { firedAt: 'asc' },
        select: { conversationId: true, firedAt: true },
    });

    const firstSentAt = new Map<string, Date>();
    for (const e of events) {
        if (!firstSentAt.has(e.conversationId)) firstSentAt.set(e.conversationId, e.firedAt);
    }

    if (firstSentAt.size === 0) {
        log('no_founders_sends', {});
        return { processed: 0, actions };
    }

    const conversations = await prisma.whatsAppConversation.findMany({
        where: { id: { in: [...firstSentAt.keys()] } },
        select: { id: true, waPhoneNumber: true, userId: true },
    });

    for (const conv of conversations) {
        try {
            if (await isAutomationPausedForConversation(conv.id)) {
                log('automation_paused', { conversationId: conv.id });
                continue;
            }

            const sentAt = firstSentAt.get(conv.id)!;
            if (hoursSince(sentAt) < 4) continue;
            if (await hasAutomationEventFired(conv.id, 'questionnaire_blood_test1_sent')) continue;

            const questionnaireStartedAt = await lastAutomationEventAt(conv.id, 'questionnaire_started');
            if (questionnaireStartedAt) continue;

            const hasBloodReport = conv.userId
                ? Boolean(await prisma.bloodReport.findFirst({ where: { userId: conv.userId }, select: { id: true } }))
                : false;
            if (hasBloodReport) continue;

            await sendQuestionnaireBloodTest1Nudge(conv.id, conv.waPhoneNumber);
            actions.push(`questionnaire_blood_test1:${conv.id.slice(-6)}`);
            log('triggered', { conversationId: conv.id });
        } catch (err) {
            logAppError('whatsapp.founders_followup.tick', err, { conversationId: conv.id });
        }
    }

    log('done', { processed: conversations.length, actions });
    return { processed: conversations.length, actions };
}

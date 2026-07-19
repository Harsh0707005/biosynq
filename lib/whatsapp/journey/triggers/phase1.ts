import { prisma } from '@/lib/prisma/db';
import {
    countAutomationEvents,
    hasAutomationEventFired,
    lastAutomationEventAt,
    recordAutomationEvent,
} from '@/lib/whatsapp/journey/automationEvents';
import { createInboxItem } from '@/lib/whatsapp/journey/inbox';
import { sendT1, sendT2, sendRA, sendRB, sendRC } from '@/lib/whatsapp/journey/phase1Messages';
import { resolveConversationName } from '@/lib/whatsapp/journey/resolveName';
import { isAutomationPausedForConversation } from '@/lib/whatsapp/adminPresence';

const HOURS = 60 * 60 * 1000;
const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:tick:phase1:${tag}]`, JSON.stringify(data ?? {}, null, 2));

function hoursAgo(date: Date): number {
    return (Date.now() - date.getTime()) / HOURS;
}

/**
 * Phase 1 (lead -> questionnaire) time-based triggers from spec Part 2.2.
 * NOTE: not yet gated to the 10am/1pm/6pm/9pm batch windows — fires whenever this is run.
 * That's a deliberate simplification for this pass (no real cron wired up yet); add the
 * time-of-day gate once this is on an actual schedule.
 */
export async function runPhase1Triggers(): Promise<{ processed: number }> {
    const conversations = await prisma.whatsAppConversation.findMany({
        where: { phase: 1 },
        select: { id: true, waPhoneNumber: true, userId: true },
    });

    log('start', { conversationCount: conversations.length });

    for (const conversation of conversations) {
        log('evaluating', { conversationId: conversation.id, waPhoneNumber: conversation.waPhoneNumber });
        await runForConversation(conversation.id, conversation.waPhoneNumber, conversation.userId);
    }

    log('done', { processed: conversations.length });
    return { processed: conversations.length };
}

async function runForConversation(conversationId: string, waPhoneNumber: string, userId: string | null): Promise<void> {
    if (await isAutomationPausedForConversation(conversationId)) {
        log('automation_paused', { conversationId });
        return;
    }

    const name = await resolveConversationName(conversationId, waPhoneNumber);

    // T1 — first contact. Every Phase-1 conversation should have exactly one.
    if (!(await hasAutomationEventFired(conversationId, 't1_sent'))) {
        log('firing_t1', { conversationId, waPhoneNumber, name });
        await sendT1(conversationId, waPhoneNumber, name);
        return;
    }

    const t1SentAt = await lastAutomationEventAt(conversationId, 't1_sent');
    const t1HoursAgo = t1SentAt ? hoursAgo(t1SentAt) : 0;

    // T2 — Day-2 fallback.
    const t2Sent = await hasAutomationEventFired(conversationId, 't2_sent');
    if (!t2Sent && t1SentAt && t1HoursAgo >= 24) {
        log('firing_t2_fallback', { conversationId, t1HoursAgo });
        await sendT2(conversationId, waPhoneNumber, name);
    } else {
        log('t2_check', { conversationId, t2Sent, t1HoursAgo, needsHours: 24 });
    }

    // R-A — Day-4, T1 CTA never tapped.
    const ctaTapped = await hasAutomationEventFired(conversationId, 'cta_t1_know_more_tapped');
    const raSent = await hasAutomationEventFired(conversationId, 'ra_sent');
    if (!ctaTapped && !raSent && t1SentAt && t1HoursAgo >= 96) {
        log('firing_ra', { conversationId, t1HoursAgo });
        await sendRA(conversationId, waPhoneNumber, name);
    } else {
        log('ra_check', { conversationId, ctaTapped, raSent, t1HoursAgo, needsHours: 96 });
    }

    // R-B — questionnaire started but not submitted.
    const questionnaireStartedAt = await lastAutomationEventAt(conversationId, 'questionnaire_started');
    const questionnaireSubmitted = await hasAutomationEventFired(conversationId, 'questionnaire_submitted');
    if (questionnaireStartedAt && !questionnaireSubmitted) {
        const rbCount = await countAutomationEvents(conversationId, 'rb_sent');
        const lastRbAt = await lastAutomationEventAt(conversationId, 'rb_sent');
        const startedHoursAgo = hoursAgo(questionnaireStartedAt);
        log('rb_check', { conversationId, rbCount, startedHoursAgo, questionnaireSubmitted });

        if (rbCount === 0 && startedHoursAgo >= 2) {
            log('firing_rb_1', { conversationId, startedHoursAgo });
            await sendRB(conversationId, waPhoneNumber, name);
        } else if (rbCount === 1 && lastRbAt && hoursAgo(lastRbAt) >= 48) {
            log('firing_rb_2', { conversationId });
            await sendRB(conversationId, waPhoneNumber, name);
        } else if (rbCount >= 2 && lastRbAt && hoursAgo(lastRbAt) >= 48) {
            if (!(await hasAutomationEventFired(conversationId, 'rb_exhausted_flagged'))) {
                log('rb_exhausted', { conversationId });
                await createInboxItem({
                    conversationId,
                    reason: 'cold — questionnaire incomplete after 2 nudges',
                    priority: 'NORMAL',
                });
                await recordAutomationEvent(conversationId, 'rb_exhausted_flagged');
            }
        }
    }

    // R-C — questionnaire submitted, blood work not booked after 120h.
    const questionnaireSubmittedAt = await lastAutomationEventAt(conversationId, 'questionnaire_submitted');
    const rcSent = await hasAutomationEventFired(conversationId, 'rc_sent');
    if (questionnaireSubmittedAt && !rcSent) {
        const submittedHoursAgo = hoursAgo(questionnaireSubmittedAt);
        const hasBloodReport = userId
            ? Boolean(await prisma.bloodReport.findFirst({ where: { userId }, select: { id: true } }))
            : false;
        log('rc_check', { conversationId, submittedHoursAgo, needsHours: 120, hasBloodReport });
        if (submittedHoursAgo >= 120 && !hasBloodReport) {
            log('firing_rc', { conversationId });
            await sendRC(conversationId, waPhoneNumber, name);
        }
    }
}

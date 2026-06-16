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

const HOURS = 60 * 60 * 1000;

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

    for (const conversation of conversations) {
        await runForConversation(conversation.id, conversation.waPhoneNumber, conversation.userId);
    }

    return { processed: conversations.length };
}

async function runForConversation(conversationId: string, waPhoneNumber: string, userId: string | null): Promise<void> {
    const name = await resolveConversationName(conversationId, waPhoneNumber);

    // T1 — first contact. Every Phase-1 conversation should have exactly one.
    if (!(await hasAutomationEventFired(conversationId, 't1_sent'))) {
        await sendT1(conversationId, waPhoneNumber, name);
        return; // nothing else can be due yet this tick
    }

    const t1SentAt = await lastAutomationEventAt(conversationId, 't1_sent');

    // T2 — Day-2 fallback if the "Know more" CTA wasn't tapped (tap-triggered T2 is handled
    // immediately in inboundHandler.ts, not here).
    const t2Sent = await hasAutomationEventFired(conversationId, 't2_sent');
    if (!t2Sent && t1SentAt && hoursAgo(t1SentAt) >= 24) {
        await sendT2(conversationId, waPhoneNumber, name);
    }

    // R-A — Day-4, T1 CTA never tapped at all (independent of whether T2 went out via fallback).
    const ctaTapped = await hasAutomationEventFired(conversationId, 'cta_t1_know_more_tapped');
    const raSent = await hasAutomationEventFired(conversationId, 'ra_sent');
    if (!ctaTapped && !raSent && t1SentAt && hoursAgo(t1SentAt) >= 96) {
        await sendRA(conversationId, waPhoneNumber, name);
    }

    // R-B — questionnaire started but not submitted, 2h then 48h-repeat, then give up.
    const questionnaireStartedAt = await lastAutomationEventAt(conversationId, 'questionnaire_started');
    const questionnaireSubmitted = await hasAutomationEventFired(conversationId, 'questionnaire_submitted');
    if (questionnaireStartedAt && !questionnaireSubmitted) {
        const rbCount = await countAutomationEvents(conversationId, 'rb_sent');
        const lastRbAt = await lastAutomationEventAt(conversationId, 'rb_sent');

        if (rbCount === 0 && hoursAgo(questionnaireStartedAt) >= 2) {
            await sendRB(conversationId, waPhoneNumber, name);
        } else if (rbCount === 1 && lastRbAt && hoursAgo(lastRbAt) >= 48) {
            await sendRB(conversationId, waPhoneNumber, name);
        } else if (rbCount >= 2 && lastRbAt && hoursAgo(lastRbAt) >= 48) {
            if (!(await hasAutomationEventFired(conversationId, 'rb_exhausted_flagged'))) {
                await createInboxItem({
                    conversationId,
                    reason: 'cold — questionnaire incomplete after 2 nudges',
                    priority: 'NORMAL',
                });
                await recordAutomationEvent(conversationId, 'rb_exhausted_flagged');
            }
        }
    }

    // R-C — questionnaire submitted, blood work not booked after 120h (Day 6).
    const questionnaireSubmittedAt = await lastAutomationEventAt(conversationId, 'questionnaire_submitted');
    const rcSent = await hasAutomationEventFired(conversationId, 'rc_sent');
    if (questionnaireSubmittedAt && !rcSent && hoursAgo(questionnaireSubmittedAt) >= 120) {
        const hasBloodReport = userId
            ? Boolean(await prisma.bloodReport.findFirst({ where: { userId }, select: { id: true } }))
            : false;
        if (!hasBloodReport) {
            await sendRC(conversationId, waPhoneNumber, name);
        }
    }
}

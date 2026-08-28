import { prisma } from '@/lib/prisma/db';
import {
    sendPhase3PlanFollowUp,
    sendPhase3PaymentLink,
    sendPhase3DoctorDelayed,
    sendPhase3PlanExpiring,
    sendPhase3PlanExpired,
    sendPaymentDetailedReminder,
    sendPaymentReminder,
    sendPaymentFollowUpReminder,
} from '@/lib/whatsapp/journey/phase3Messages';
import { hasAutomationEventFired } from '@/lib/whatsapp/journey/automationEvents';
import { logAppError } from '@/lib/logging/appErrorLog';
import { isAutomationPausedForConversation } from '@/lib/whatsapp/adminPresence';

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:phase3:tick:${tag}]`, JSON.stringify(data ?? {}));

function hoursSince(d: Date): number {
    return (Date.now() - d.getTime()) / 3_600_000;
}

function daysSince(d: Date): number {
    return hoursSince(d) / 24;
}

export async function runPhase3Tick(): Promise<{ processed: number; actions: string[] }> {
    const actions: string[] = [];

    const phase3Convs = await prisma.whatsAppConversation.findMany({
        where: { phase: 3, userId: { not: null } },
        select: { id: true, userId: true },
    });

    if (phase3Convs.length === 0) {
        log('no_phase3_conversations', {});
        return { processed: 0, actions };
    }

    const userIds = phase3Convs.map(c => c.userId as string);

    // Latest IPDs per user.
    const ipds = await prisma.iPD.findMany({
        where: { userId: { in: userIds } },
        orderBy: { version: 'desc' },
        select: { id: true, userId: true, state: true, createdAt: true, updatedAt: true },
    });

    // Dedupe to latest IPD per user.
    const latestIpd = new Map<string, typeof ipds[0]>();
    for (const ipd of ipds) {
        if (!latestIpd.has(ipd.userId)) latestIpd.set(ipd.userId, ipd);
    }

    // Orders that are confirmed (not pending/failed) per user.
    const confirmedOrders = await prisma.order.findMany({
        where: { userId: { in: userIds }, status: { notIn: ['pending', 'failed'] } },
        select: { userId: true },
        distinct: ['userId'],
    });
    const paidUserIds = new Set(confirmedOrders.map(o => o.userId));

    // Get plan_ready and results_received event timestamps per conversation.
    const eventKeys = [
        'phase3_plan_ready_sent',
        'phase2_results_received',
        'ipd_released_to_user',
        'payment_template_detailed_sent',
        'payment_template_sent',
    ];
    const events = await prisma.whatsAppAutomationEvent.findMany({
        where: {
            conversationId: { in: phase3Convs.map(c => c.id) },
            eventKey: { in: eventKeys },
        },
        orderBy: { firedAt: 'asc' },
        select: { conversationId: true, eventKey: true, firedAt: true },
    });

    // First occurrence of each event key per conversation.
    const eventMap = new Map<string, Date>();
    for (const e of events) {
        const k = `${e.conversationId}:${e.eventKey}`;
        if (!eventMap.has(k)) eventMap.set(k, e.firedAt);
    }

    log('processing', { count: phase3Convs.length });

    for (const conv of phase3Convs) {
        const userId = conv.userId as string;
        const ipd = latestIpd.get(userId);
        const hasPaid = paidUserIds.has(userId);

        try {
            if (await isAutomationPausedForConversation(conv.id)) {
                log('automation_paused', { conversationId: conv.id });
                continue;
            }

            const planReadyAt = eventMap.get(`${conv.id}:phase3_plan_ready_sent`);
            const resultsReceivedAt = eventMap.get(`${conv.id}:phase2_results_received`);
            const releasedAt = eventMap.get(`${conv.id}:ipd_released_to_user`);
            const paymentReminderSentAt = eventMap.get(`${conv.id}:payment_template_sent`);

            // ── CASE 1: No approved IPD yet → check for doctor-delayed ──────────────
            if (!ipd || ipd.state !== 'ADMIN_APPROVED') {
                if (resultsReceivedAt && hoursSince(resultsReceivedAt) >= 24) {
                    if (!(await hasAutomationEventFired(conv.id, 'phase3_doctor_delayed_sent'))) {
                        await sendPhase3DoctorDelayed(userId);
                        actions.push(`doctor_delayed:${userId.slice(-6)}`);
                        log('doctor_delayed_triggered', { userId });
                    }
                }
                continue;
            }

            // ── CASE 2: Plan ready, check time-based follow-ups ──────────────────────
            if (!planReadyAt || hasPaid) continue;

            const hoursSincePlan = hoursSince(planReadyAt);
            const daysSincePlan  = hoursSincePlan / 24;

            // Detailed payment nudge — 2h after IPD released to user, if still unpaid.
            if (releasedAt && hoursSince(releasedAt) >= 2) {
                if (!(await hasAutomationEventFired(conv.id, 'payment_template_detailed_sent'))) {
                    await sendPaymentDetailedReminder(userId);
                    actions.push(`payment_detailed:${userId.slice(-6)}`);
                    log('payment_detailed_triggered', { userId });
                }
            }

            // Payment reminder — 6h after IPD released to user ("Release to User"), if still unpaid.
            if (releasedAt && hoursSince(releasedAt) >= 6) {
                if (!(await hasAutomationEventFired(conv.id, 'payment_template_sent'))) {
                    await sendPaymentReminder(userId);
                    actions.push(`payment_reminder:${userId.slice(-6)}`);
                    log('payment_reminder_triggered', { userId });
                }
            }

            // Payment follow-up — 6h after payment_template was sent, if still unpaid.
            if (paymentReminderSentAt && hoursSince(paymentReminderSentAt) >= 6) {
                if (!(await hasAutomationEventFired(conv.id, 'payment_template_follow_up_sent'))) {
                    await sendPaymentFollowUpReminder(userId);
                    actions.push(`payment_followup:${userId.slice(-6)}`);
                    log('payment_followup_triggered', { userId });
                }
            }

            // 30-min follow-up (fires once between 25 min and 2h after plan ready).
            if (hoursSincePlan >= 0.417 && hoursSincePlan < 2) {
                if (!(await hasAutomationEventFired(conv.id, 'phase3_plan_followup_sent'))) {
                    await sendPhase3PlanFollowUp(userId);
                    actions.push(`plan_followup:${userId.slice(-6)}`);
                    log('plan_followup_triggered', { userId });
                }
            }

            // Payment link — 24h after plan ready.
            if (hoursSincePlan >= 24) {
                if (!(await hasAutomationEventFired(conv.id, 'phase3_payment_link_sent'))) {
                    await sendPhase3PaymentLink(userId);
                    actions.push(`payment_link:${userId.slice(-6)}`);
                    log('payment_link_triggered', { userId });
                }
            }

            // Day 5 expiry reminder.
            if (daysSincePlan >= 5) {
                if (!(await hasAutomationEventFired(conv.id, 'phase3_plan_expiry_day5_sent'))) {
                    await sendPhase3PlanExpiring(userId);
                    actions.push(`plan_expiry_day5:${userId.slice(-6)}`);
                    log('plan_expiry_day5_triggered', { userId });
                }
            }

            // Day 7 plan expired.
            if (daysSincePlan >= 7) {
                if (!(await hasAutomationEventFired(conv.id, 'phase3_plan_expiry_day7_sent'))) {
                    await sendPhase3PlanExpired(userId);
                    actions.push(`plan_expiry_day7:${userId.slice(-6)}`);
                    log('plan_expiry_day7_triggered', { userId });
                }
            }
        } catch (err) {
            logAppError('whatsapp.phase3.tick', err, { userId, convId: conv.id });
        }
    }

    log('tick_done', { processed: phase3Convs.length, actions });
    return { processed: phase3Convs.length, actions };
}

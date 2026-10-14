/**
 * Housekeeping for the monthly check-in, run from the 15-minute tick:
 *
 *  1. Invite: once the questionnaire opens (day 21 of the kit), send the WhatsApp template once.
 *  2. Retry: a submitted check-in whose plan never got built (a failed or skipped job) is queued
 *     again, a few times, so a person is never left waiting on nothing.
 *
 * Meta template: `month_recalibration_invite` (language: en, category: utility)
 *
 *   Hi {{1}}, it's almost time for your {{2}} plan.
 *
 *   Take a few minutes to tell us how this month went. Our doctors use your answers to recalibrate your
 *   kit around where you are now, so your next month fits you better.
 *
 *   Button (URL): "Start my check-in" → https://uveraa.com/recalibrate
 */
import { prisma } from '@/lib/prisma/db';
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { logAppError } from '@/lib/logging/appErrorLog';
import { PAID_KIT_ORDER_STATUSES } from '@/lib/payment/foundersDiscount';
import { getRecalibrationState, queueRecalibrationPlan, RECALIBRATION_OPENS_ON_DAY } from './service';

export const RECALIBRATION_INVITE_TEMPLATE = 'month_recalibration_invite';

/** Give a job this long to finish before treating a missing plan as stuck. */
const STUCK_AFTER_MS = 20 * 60 * 1000;
/**
 * A plan that keeps failing is tried at most this many times per window, so a provider outage (an
 * exhausted OpenAI balance, say) does not hammer it, yet building resumes by itself once it clears.
 */
const MAX_FAILED_JOBS = 3;
const FAILURE_WINDOW_MS = 2 * 60 * 60 * 1000;

export async function runRecalibrationInvites(): Promise<{ processed: number; actions: string[] }> {
    const actions: string[] = [];
    // Day 21 needs at least 20 calendar days since Day 1, whatever has been skipped.
    const startedBefore = new Date(Date.now() - (RECALIBRATION_OPENS_ON_DAY - 1) * 24 * 3600 * 1000);
    const users = await prisma.user.findMany({
        where: {
            day1StartDate: { not: null, lte: startedBefore },
            orders: { some: { uvOrderId: { not: null }, status: { in: [...PAID_KIT_ORDER_STATUSES] } } },
        },
        select: { id: true, name: true, phoneNumber: true, whatsappNumber: true },
    });

    for (const user of users) {
        try {
            const state = await getRecalibrationState(user.id);
            // Already started or sent: nothing to invite them to.
            if (state.phase !== 'open' || state.cycleNumber == null) continue;
            const phone = user.phoneNumber || user.whatsappNumber;
            if (!phone) continue;

            const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(phone);
            const eventKey = `recalibration_invite:${state.cycleNumber}`;
            if (await hasAutomationEventFired(conversationId, eventKey)) continue;

            const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
                templateName: RECALIBRATION_INVITE_TEMPLATE,
                bypassAutomationPause: true,
                components: [
                    {
                        type: 'body',
                        parameters: [
                            { type: 'text', text: user.name?.trim().split(/\s+/)[0] || 'there' },
                            { type: 'text', text: `Month ${state.cycleNumber}` },
                        ],
                    },
                ],
            });
            if (!result.success) continue;
            await recordAutomationEvent(conversationId, eventKey);
            actions.push(`recalibration_invite:${user.id.slice(-6)}:m${state.cycleNumber}`);
        } catch (err) {
            logAppError('recalibration.invite', err, { userId: user.id });
        }
    }
    return { processed: users.length, actions };
}

export async function retryStuckRecalibrationPlans(): Promise<{ processed: number; actions: string[] }> {
    const actions: string[] = [];
    const stuck = await prisma.recalibration.findMany({
        where: {
            status: 'submitted',
            ipdId: null,
            submittedAt: { lte: new Date(Date.now() - STUCK_AFTER_MS) },
        },
        select: { userId: true },
    });

    for (const row of stuck) {
        try {
            const failed = await prisma.iPDGenerationJob.count({
                where: {
                    userId: row.userId,
                    status: 'FAILED',
                    startedAt: { gte: new Date(Date.now() - FAILURE_WINDOW_MS) },
                },
            });
            if (failed >= MAX_FAILED_JOBS) continue;
            if (await queueRecalibrationPlan(row.userId)) actions.push(`recalibration_retry:${row.userId.slice(-6)}`);
        } catch (err) {
            logAppError('recalibration.retry', err, { userId: row.userId });
        }
    }
    return { processed: stuck.length, actions };
}

export async function runRecalibrationTick() {
    const invites = await runRecalibrationInvites();
    const retries = await retryStuckRecalibrationPlans();
    return { invites, retries };
}

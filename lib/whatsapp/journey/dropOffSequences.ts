/**
 * The two abandonment sequences from the journey spec: people who started checkout and did not
 * pay, and people who started the questionnaire and did not finish it.
 *
 * Both run from the 15-minute tick, and both work the same way: an anchor time, a list of steps
 * at fixed offsets from it, and at most one message per person per tick — the latest step that
 * has come due. Catching up four missed steps at once would arrive as four WhatsApps in one
 * minute, which reads as a malfunction rather than a nudge.
 *
 * Everything here is MARKETING, so it is skipped for anyone who has turned reminders off, and it
 * stops the moment the thing it is nudging about is done.
 *
 * The questionnaire half replaces `rb_questionnaire_started`, which nudged the same people at
 * 2 hours and again at 48. Running both would have been four messages about one abandoned quiz.
 */
import { prisma } from '@/lib/prisma/db';
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { inFailureCooldown, recordSendFailure } from '@/lib/whatsapp/journey/sendCooldown';
import { logAppError } from '@/lib/logging/appErrorLog';
import { UNPAID_ORDER_STATUSES } from '@/lib/plan/bloodStep';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Total questions in the master quiz; conditional questions mean this is a close estimate. */
const TOTAL_QUIZ_QUESTIONS = 71;
/** Above this, the spec treats someone as "at 80%" and uses the shorter, nearly-there copy. */
const NEARLY_DONE_PERCENT = 80;

/** Nobody is chased forever: past this, an abandoned journey is cold, not in progress. */
const SEQUENCE_WINDOW_MS = 14 * DAY;

/**
 * Nothing that happened before these sequences existed is chased.
 *
 * Without this, the first tick after deploying would look back over a fortnight of abandoned
 * checkouts and half-finished questionnaires and message every one of them at once — hundreds of
 * marketing WhatsApps in a minute, to people who dropped off weeks ago and have heard nothing
 * since. Only drop-offs from here on enter the sequence.
 */
const SEQUENCE_LIVE_FROM = new Date('2026-11-03T00:00:00.000Z');

/**
 * Most messages one tick may send per sequence. The tick runs every 15 minutes, so a genuine
 * backlog still clears quickly, but a mistake in the query above cannot turn into a thousand
 * messages before anyone notices.
 */
const MAX_SENDS_PER_TICK = 25;

/** The later of the cutoff and the window, as the earliest anchor worth looking at. */
function earliestAnchor(now: number): Date {
    const windowStart = new Date(now - SEQUENCE_WINDOW_MS);
    return windowStart > SEQUENCE_LIVE_FROM ? windowStart : SEQUENCE_LIVE_FROM;
}

interface Step {
    /** Suffix of the automation event key, so each step is recorded separately. */
    key: string;
    afterMs: number;
    template: string;
}

const CHECKOUT_STEPS: Step[] = [
    { key: 'checkout_1hr', afterMs: 1 * HOUR, template: 'checkout_drop_off_1hr' },
    { key: 'checkout_24hrs', afterMs: 24 * HOUR, template: 'checkout_drop_off_24hrs' },
    { key: 'checkout_72hrs', afterMs: 72 * HOUR, template: 'checkout_drop_off_72_hrs' },
    { key: 'checkout_7days', afterMs: 7 * DAY, template: 'checkout_drop_off_7_days' },
];

const QUIZ_STEPS_PARTWAY: Step[] = [
    { key: 'quiz_partway_1hr', afterMs: 1 * HOUR, template: 'q_aire_drop_off_1_1hr' },
    { key: 'quiz_partway_24hr', afterMs: 24 * HOUR, template: 'q_aire_drop_off_1_24hr' },
];

const QUIZ_STEPS_NEARLY_DONE: Step[] = [
    { key: 'quiz_nearly_1hr', afterMs: 1 * HOUR, template: 'q_aire_drop_off_80_1hr' },
    { key: 'quiz_nearly_24hrs', afterMs: 24 * HOUR, template: 'q_aire_drop_off_80_24hrs' },
];

/** The newest step whose delay has elapsed and which has not been sent yet, or null. */
async function dueStep(conversationId: string, steps: Step[], sinceMs: number): Promise<Step | null> {
    // Newest first: if several came due while nothing was sent, only the latest still applies.
    for (const step of [...steps].reverse()) {
        if (sinceMs < step.afterMs) continue;
        if (await hasAutomationEventFired(conversationId, step.key)) return null;
        return step;
    }
    return null;
}

/** True when any step in this sequence has already gone out, so later ones are the only ones left. */
async function sendStep(
    userId: string,
    step: Step,
    buildParams: (firstName: string) => Array<{ type: 'text'; text: string }>,
): Promise<boolean> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, phoneNumber: true, whatsappNumber: true, whatsappRemindersEnabled: true },
    });
    if (!user || !user.whatsappRemindersEnabled) return false;
    const phone = user.phoneNumber || user.whatsappNumber;
    if (!phone) return false;

    const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(phone);
    if (await inFailureCooldown(conversationId, step.key)) return false;

    const firstName = user.name?.trim().split(/\s+/)[0] || 'there';
    const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
        templateName: step.template,
        components: [{ type: 'body', parameters: buildParams(firstName) }],
    });
    if (!result.success) {
        await recordSendFailure(conversationId, step.key);
        return false;
    }
    await recordAutomationEvent(conversationId, step.key);
    return true;
}

/**
 * Checkout started, never paid.
 *
 * The anchor is the unpaid order itself rather than a visit to /plan: an order row means they
 * reached the payment sheet, which is what "your checkout is saved" refers to.
 */
export async function runCheckoutDropOffs(): Promise<{ processed: number; actions: string[] }> {
    const actions: string[] = [];
    const now = Date.now();

    const candidates = await prisma.order.findMany({
        where: {
            status: { in: UNPAID_ORDER_STATUSES },
            createdAt: { gte: earliestAnchor(now), lte: new Date(now - CHECKOUT_STEPS[0].afterMs) },
            user: { whatsappRemindersEnabled: true },
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true, userId: true, createdAt: true },
    });

    // One person can abandon twice; only their most recent attempt drives the sequence.
    const latestByUser = new Map<string, { createdAt: Date }>();
    for (const o of candidates) if (!latestByUser.has(o.userId)) latestByUser.set(o.userId, o);

    for (const [userId, order] of latestByUser) {
        if (actions.length >= MAX_SENDS_PER_TICK) break;
        try {
            // Anyone who has since paid anything is out of the sequence entirely.
            const paid = await prisma.order.count({
                where: { userId, status: { notIn: UNPAID_ORDER_STATUSES } },
            });
            if (paid > 0) continue;

            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: { phoneNumber: true, whatsappNumber: true },
            });
            const phone = user?.phoneNumber || user?.whatsappNumber;
            if (!phone) continue;
            const { id: conversationId } = await getOrCreateConversationByPhone(phone);

            const step = await dueStep(conversationId, CHECKOUT_STEPS, now - order.createdAt.getTime());
            if (!step) continue;

            // The 7-day message names what they told us was bothering them. Without that answer
            // the sentence would be about nothing, so it is skipped rather than made generic.
            let concern: string | null = null;
            if (step.template === 'checkout_drop_off_7_days') {
                concern = await topConcern(userId);
                if (!concern) continue;
            }

            const sent = await sendStep(userId, step, (firstName) =>
                concern
                    ? [{ type: 'text', text: firstName }, { type: 'text', text: concern }]
                    : [{ type: 'text', text: firstName }],
            );
            if (sent) actions.push(`${step.key}:${userId.slice(-6)}`);
        } catch (err) {
            logAppError('whatsapp.checkout_drop_off', err, { userId });
        }
    }

    return { processed: latestByUser.size, actions };
}

/** Their own words for what is wrong, lowercased to sit inside a sentence. */
async function topConcern(userId: string): Promise<string | null> {
    const row = await prisma.quizResponse.findFirst({
        where: { userId, questionId: 'goals' },
        select: { answer: true },
    });
    const raw = row?.answer;
    const first = Array.isArray(raw) ? raw[0] : raw;
    const text = typeof first === 'string' ? first.trim() : null;
    if (!text) return null;
    return text.length > 60 ? null : text.toLowerCase();
}

/**
 * Questionnaire started, never finished.
 *
 * Progress is counted from saved answers against the master question count. Conditional
 * questions mean that is an estimate, which is fine: it only decides which of two wordings to
 * use, not whether to send at all.
 */
export async function runQuizDropOffs(): Promise<{ processed: number; actions: string[] }> {
    const actions: string[] = [];
    const now = Date.now();

    const candidates = await prisma.user.findMany({
        where: {
            hasCompletedQuiz: false,
            whatsappRemindersEnabled: true,
            quizResponses: {
                some: {
                    updatedAt: {
                        gte: earliestAnchor(now),
                        lte: new Date(now - QUIZ_STEPS_PARTWAY[0].afterMs),
                    },
                },
            },
        },
        select: {
            id: true,
            phoneNumber: true,
            whatsappNumber: true,
            _count: { select: { quizResponses: true } },
            quizResponses: { orderBy: { updatedAt: 'desc' }, take: 1, select: { updatedAt: true } },
        },
    });

    for (const user of candidates) {
        if (actions.length >= MAX_SENDS_PER_TICK) break;
        try {
            const lastAnswer = user.quizResponses[0]?.updatedAt;
            if (!lastAnswer) continue;
            const phone = user.phoneNumber || user.whatsappNumber;
            if (!phone) continue;

            const { id: conversationId } = await getOrCreateConversationByPhone(phone);
            const percent = Math.round((user._count.quizResponses / TOTAL_QUIZ_QUESTIONS) * 100);
            const steps = percent >= NEARLY_DONE_PERCENT ? QUIZ_STEPS_NEARLY_DONE : QUIZ_STEPS_PARTWAY;

            const step = await dueStep(conversationId, steps, now - lastAnswer.getTime());
            if (!step) continue;

            const sent = await sendStep(user.id, step, (firstName) => [{ type: 'text', text: firstName }]);
            if (sent) actions.push(`${step.key}:${user.id.slice(-6)}`);
        } catch (err) {
            logAppError('whatsapp.quiz_drop_off', err, { userId: user.id });
        }
    }

    return { processed: candidates.length, actions };
}

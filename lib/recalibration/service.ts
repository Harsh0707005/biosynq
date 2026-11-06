/**
 * Server side of the monthly recalibration: when it opens, what it knows about the person, saving
 * answers, and handing a finished one to the plan pipeline.
 *
 * The flow for every month after the first is the same: day 21 of the current kit the questionnaire
 * opens → they submit → a new IPD (cycleNumber = next month) is generated → admin approves → doctor
 * approves → admin releases → they see it on the dashboard and pay.
 */
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getIstClock } from '@/lib/time/ist';
import { countPaidKitOrders, PAID_KIT_ORDER_STATUSES } from '@/lib/payment/foundersDiscount';
import { RELEASED_IPD_STATES, pickLatestReleasedIpd } from '@/lib/ipd/pickLatestReleasedIpd';
import { TRACKER_CYCLE_DAYS, dateKeyForRunningDay, startKeyOf, trackerPosition } from '@/lib/tracker/skipDays';
import { logAppError } from '@/lib/logging/appErrorLog';
import {
    applyRecalibrationOverlay,
    buildRecalibrationSnapshot,
    deriveRecalibrationFlags,
    type RecalFlag,
} from './flags';
import {
    buildRecalibrationSteps,
    firstIncompleteStep,
    sanitizeRecalAnswers,
    type RecalAnswers,
    type RecalContext,
    type RecalGoals,
} from './questions';

export { RECALIBRATION_OPENS_ON_DAY } from './constants';
import { RECALIBRATION_OPENS_ON_DAY } from './constants';

export type RecalibrationPhase =
    /** Nothing to do yet: no kit running, or the questionnaire is not open. */
    | 'locked'
    | 'open'
    | 'in_progress'
    /** Submitted; the plan is being built or reviewed. */
    | 'submitted'
    /** The new plan has been released: review and pay. */
    | 'released';

export type RecalibrationState = {
    /** The kit being planned: 2 = Month 2. null when there is no kit running to follow. */
    cycleNumber: number | null;
    phase: RecalibrationPhase;
    /** Tracker days until it opens (when locked). */
    daysUntilOpen: number | null;
    runningDay: number | null;
};

const lockedState = (extra: Partial<RecalibrationState> = {}): RecalibrationState => ({
    cycleNumber: null,
    phase: 'locked',
    daysUntilOpen: null,
    runningDay: null,
    ...extra,
});

const asStrings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const asString = (v: unknown): string => (typeof v === 'string' ? v : '');

/**
 * When the kit the person is currently taking actually began.
 *
 * `User.day1StartDate` is overwritten every time someone presses Day 1, so it is the start of
 * the *current* kit, not of the whole journey. That is only true once they have pressed it for
 * the kit they are on: between paying for a renewal and starting it, `day1StartDate` still
 * points at the previous kit, which is how the day-21 window used to spring open the moment a
 * renewal was paid for.
 *
 * `Order.day1ConfirmedAt` would be the clean signal, but it is unset on a third of delivered
 * kits, so gating on it would strand exactly the people who most need the renewal prompt.
 * Instead: trust `day1StartDate` when it belongs to the current kit (it may be backdated by the
 * user, which we want to honour), otherwise fall back to the date the kit was delivered — they
 * have it in hand even if they never pressed the button. Neither available means the kit has
 * not started and there is nothing to be 21 days into.
 */
async function currentKitStart(userId: string): Promise<Date | null> {
    const [user, latestPaid] = await Promise.all([
        prisma.user.findUnique({ where: { id: userId }, select: { day1StartDate: true } }),
        prisma.order.findFirst({
            where: { userId, uvOrderId: { not: null }, status: { in: [...PAID_KIT_ORDER_STATUSES] } },
            orderBy: { createdAt: 'desc' },
            select: { createdAt: true, deliveryDate: true },
        }),
    ]);
    if (!latestPaid) return null;

    const day1 = user?.day1StartDate ?? null;
    // Compared on IST calendar days: paying and starting on the same day is a start.
    if (day1 && startKeyOf(day1) >= startKeyOf(latestPaid.createdAt)) return day1;
    return latestPaid.deliveryDate ?? null;
}

async function loadTracker(userId: string) {
    const start = await currentKitStart(userId);
    if (!start) return null;
    const skipRows = await prisma.trackerSkip.findMany({ where: { userId }, select: { dateKey: true } });
    const skips = new Set(skipRows.map((r) => r.dateKey));
    const startKey = startKeyOf(start);
    const todayKey = getIstClock().dateKey;
    return { startKey, skips, todayKey, position: trackerPosition(startKey, skips, todayKey) };
}

export async function getRecalibrationState(userId: string): Promise<RecalibrationState> {
    const paidKits = await countPaidKitOrders(userId);
    if (paidKits < 1) return lockedState();
    const cycleNumber = paidKits + 1;

    const tracker = await loadTracker(userId);
    if (!tracker) return lockedState({ cycleNumber });

    // Day of the kit they are on now, because the tracker restarts with each kit. The old
    // formula, (cycleNumber - 2) * 30 + 21, assumed one unbroken clock across every cycle and
    // that each kit began the day the last one ended. Neither holds: people renew late, and
    // the clock resets when they press Day 1. For anyone past month 1 it was wrong in both
    // directions — the month-3 check-in appeared the instant month 2 was paid for, then
    // vanished again once month 2 was actually started, not to return until 21 days after
    // month 2 had already ended.
    const runningDay = tracker.position.runningDay;
    const opensOnRunningDay = RECALIBRATION_OPENS_ON_DAY;

    const [row, released] = await Promise.all([
        prisma.recalibration.findUnique({
            where: { userId_cycleNumber: { userId, cycleNumber } },
            select: { status: true },
        }),
        prisma.iPD.findFirst({
            where: { userId, cycleNumber, state: { in: RELEASED_IPD_STATES } },
            select: { id: true },
        }),
    ]);

    if (released) return { cycleNumber, phase: 'released', daysUntilOpen: null, runningDay };
    if (row?.status === 'submitted') return { cycleNumber, phase: 'submitted', daysUntilOpen: null, runningDay };
    if (runningDay >= opensOnRunningDay) {
        return { cycleNumber, phase: row ? 'in_progress' : 'open', daysUntilOpen: null, runningDay };
    }
    return { cycleNumber, phase: 'locked', daysUntilOpen: opensOnRunningDay - runningDay, runningDay };
}

// ─── Context ──────────────────────────────────────────────────────────────────────────────

const STRESS_SKU = /ashwagandha|rhodiola|theanine|brahmi|bacopa|holy basil|tulsi|stress|cortisol|calm/i;

type StackItem = { name?: unknown; category?: unknown; dosage?: unknown; dosagePerDay?: unknown };

function stackItems(clinicalEvaluation: unknown): StackItem[] {
    const stack = (clinicalEvaluation as { stack?: { mandatory?: unknown; optional?: unknown } } | null)?.stack;
    const all = [
        ...(Array.isArray(stack?.mandatory) ? stack!.mandatory : []),
        ...(Array.isArray(stack?.optional) ? stack!.optional : []),
    ];
    return all.filter((i): i is StackItem => !!i && typeof i === 'object');
}

/** Month 1's answers with every earlier recalibration laid over them: the baseline for the next one. */
async function loadBaselineQuestionnaire(userId: string, beforeCycle: number) {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
            name: true,
            gender: true,
            quizResponses: { where: { section: 'lifestyle' }, select: { questionId: true, answer: true } },
            questionnaireResponse: { select: { responses: true } },
        },
    });
    if (!user) return null;

    let q: Record<string, unknown> = {};
    const onboarding = user.questionnaireResponse?.responses;
    if (onboarding && typeof onboarding === 'object' && !Array.isArray(onboarding)) {
        const o = onboarding as Record<string, unknown>;
        if (o.goals && typeof o.goals === 'object') q.goals = o.goals;
    }
    for (const r of user.quizResponses) q[r.questionId] = r.answer;

    const earlier = await prisma.recalibration.findMany({
        where: { userId, status: 'submitted', cycleNumber: { lt: beforeCycle } },
        orderBy: { cycleNumber: 'asc' },
        select: { responses: true },
    });
    for (const r of earlier) q = applyRecalibrationOverlay(q, (r.responses ?? {}) as RecalAnswers);

    return { user, questionnaire: q };
}

async function previousAdherence(userId: string, cycleNumber: number) {
    const tracker = await loadTracker(userId);
    if (!tracker) return null;

    const firstRunning = (cycleNumber - 2) * TRACKER_CYCLE_DAYS + 1;
    // Through yesterday: today's dose may not be logged yet and should not read as missed.
    const lastRunning = Math.min(tracker.position.runningDay - 1, (cycleNumber - 1) * TRACKER_CYCLE_DAYS);
    const totalDays = lastRunning - firstRunning + 1;
    if (totalDays < 1) return null;

    const logs = await prisma.supplementLog.findMany({
        where: { userId },
        select: { dateKey: true, takenAt: true, status: true },
    });
    const takenKeys = new Set(
        logs.filter((l) => l.status !== 'missed').map((l) => l.dateKey || getIstClock(l.takenAt).dateKey),
    );
    let daysTaken = 0;
    for (let n = firstRunning; n <= lastRunning; n++) {
        if (takenKeys.has(dateKeyForRunningDay(tracker.startKey, tracker.skips, n))) daysTaken++;
    }
    return { daysTaken, totalDays, pct: Math.round((daysTaken / totalDays) * 100) };
}

export async function loadRecalibrationContext(userId: string, cycleNumber: number): Promise<RecalContext | null> {
    const base = await loadBaselineQuestionnaire(userId, cycleNumber);
    if (!base) return null;
    const { user, questionnaire: q } = base;

    const gender = asString(q.gender) || user.gender || null;
    const goals = q.goals && typeof q.goals === 'object' ? (q.goals as RecalGoals) : null;

    const stressSymptoms = asStrings(q.stressSymptoms);
    const showStressQuestion = stressSymptoms.some((s) => !/^none of/i.test(s));

    // The plan they are on now, not a default: the question names the supplement they actually take.
    const ipds = await prisma.iPD.findMany({
        where: { userId, state: { in: RELEASED_IPD_STATES } },
        orderBy: { version: 'desc' },
        take: 10,
        select: { state: true, clinicalEvaluation: true },
    });
    const items = stackItems(pickLatestReleasedIpd(ipds)?.clinicalEvaluation);
    const named = (i: StackItem) => asString(i.name).trim();
    const stressItem =
        items.find((i) => /stress/i.test(asString(i.category))) ?? items.find((i) => STRESS_SKU.test(named(i)));

    const conditions = [
        ...asStrings(q.diagnosedConditions).filter((c) => c !== 'Other' && !/^none of/i.test(c)),
        ...(asString(q.diagnosedOtherDetails).trim() ? [asString(q.diagnosedOtherDetails).trim()] : []),
    ];
    const medsRaw = q.medicationDetails;
    const medications = Array.isArray(medsRaw) ? asStrings(medsRaw) : asString(medsRaw).trim() ? [asString(medsRaw).trim()] : [];
    const supplements = [
        ...asStrings(q.currentSupplements).filter((s) => !/^none/i.test(s) && s !== 'Other'),
        ...(asString(q.currentSupplementsOtherDetails).trim() ? [asString(q.currentSupplementsOtherDetails).trim()] : []),
    ];

    return {
        cycleNumber,
        firstName: user.name?.trim().split(/\s+/)[0] || 'there',
        gender,
        goals,
        showStressQuestion,
        stressSupplementName: stressItem ? named(stressItem) : null,
        onFile: { conditions, medications, supplements },
        adherence: await previousAdherence(userId, cycleNumber),
        hasBiotin: items.some((i) => /biotin/i.test(named(i))),
    };
}

// ─── Reading and saving ───────────────────────────────────────────────────────────────────

export async function getRecalibrationForUser(userId: string) {
    const state = await getRecalibrationState(userId);
    if (state.cycleNumber == null || (state.phase !== 'open' && state.phase !== 'in_progress')) {
        return { state, context: null, answers: {} as RecalAnswers };
    }
    const [context, row] = await Promise.all([
        loadRecalibrationContext(userId, state.cycleNumber),
        prisma.recalibration.findUnique({
            where: { userId_cycleNumber: { userId, cycleNumber: state.cycleNumber } },
            select: { responses: true },
        }),
    ]);
    return { state, context, answers: ((row?.responses ?? {}) as RecalAnswers) };
}

export async function saveRecalibrationAnswers(
    userId: string,
    rawAnswers: unknown,
): Promise<{ ok: true; answers: RecalAnswers } | { ok: false; error: string; status: number }> {
    const { state, context } = await getRecalibrationForUser(userId);
    if (!context || state.cycleNumber == null) {
        return { ok: false, error: 'The questionnaire is not open yet.', status: 409 };
    }
    const answers = sanitizeRecalAnswers(buildRecalibrationSteps(context), rawAnswers);
    await prisma.recalibration.upsert({
        where: { userId_cycleNumber: { userId, cycleNumber: state.cycleNumber } },
        create: {
            userId,
            cycleNumber: state.cycleNumber,
            responses: answers as Prisma.InputJsonValue,
        },
        // A submitted questionnaire is final: only an open one takes new answers.
        update: { responses: answers as Prisma.InputJsonValue },
    });
    return { ok: true, answers };
}

export async function submitRecalibration(
    userId: string,
    rawAnswers: unknown,
): Promise<
    | { ok: true; cycleNumber: number; flags: RecalFlag[]; planQueued: boolean }
    | { ok: false; error: string; status: number }
> {
    const { state, context } = await getRecalibrationForUser(userId);
    if (!context || state.cycleNumber == null) {
        return { ok: false, error: 'The questionnaire is not open yet.', status: 409 };
    }
    const steps = buildRecalibrationSteps(context);
    const answers = sanitizeRecalAnswers(steps, rawAnswers);
    const missing = firstIncompleteStep(steps, answers);
    if (missing < steps.length) {
        return { ok: false, error: `Please answer "${steps[missing]!.title}" before finishing.`, status: 400 };
    }

    const flags = deriveRecalibrationFlags(answers, context);
    const cycleNumber = state.cycleNumber;
    await prisma.recalibration.upsert({
        where: { userId_cycleNumber: { userId, cycleNumber } },
        create: {
            userId,
            cycleNumber,
            status: 'submitted',
            submittedAt: new Date(),
            responses: answers as Prisma.InputJsonValue,
            context: { ...context, flags } as unknown as Prisma.InputJsonValue,
        },
        update: {
            status: 'submitted',
            submittedAt: new Date(),
            responses: answers as Prisma.InputJsonValue,
            context: { ...context, flags } as unknown as Prisma.InputJsonValue,
        },
    });

    const planQueued = await queueRecalibrationPlan(userId);
    return { ok: true, cycleNumber, flags, planQueued };
}

/** Starts the plan job for a submitted recalibration. A job already running for them is left alone. */
export async function queueRecalibrationPlan(userId: string): Promise<boolean> {
    try {
        // Imported here: the worker pulls in the whole generation pipeline.
        const { enqueueAndDispatch } = await import('@/lib/ipd/worker');
        const job = await enqueueAndDispatch({ userId, triggeredBy: 'auto', skipReadiness: true });
        return !job.alreadyRunning;
    } catch (err) {
        logAppError('recalibration.enqueue', err, { userId });
        return false;
    }
}

// ─── Used by the plan pipeline ────────────────────────────────────────────────────────────

/**
 * The submitted recalibration waiting for a plan, with the questionnaire the generators should see:
 * the baseline with this month's changes laid over it and a `recalibration` block explaining them.
 */
export async function loadPendingRecalibrationForPipeline(userId: string) {
    const recal = await prisma.recalibration.findFirst({
        where: { userId, status: 'submitted', ipdId: null },
        orderBy: { cycleNumber: 'desc' },
    });
    return recal ? buildPipelineRecalibration(recal) : null;
}

/** The recalibration a plan was built from, so an admin regenerate keeps the month's changes. */
export async function loadRecalibrationForIpd(ipdId: string) {
    const recal = await prisma.recalibration.findFirst({ where: { ipdId, status: 'submitted' } });
    return recal ? buildPipelineRecalibration(recal) : null;
}

async function buildPipelineRecalibration(recal: {
    id: string;
    userId: string;
    cycleNumber: number;
    responses: Prisma.JsonValue;
    context: Prisma.JsonValue | null;
}) {
    const userId = recal.userId;
    const answers = (recal.responses ?? {}) as RecalAnswers;
    const base = await loadBaselineQuestionnaire(userId, recal.cycleNumber);
    const context = (recal.context ?? null) as (RecalContext & { flags?: RecalFlag[] }) | null;
    const flags = deriveRecalibrationFlags(answers, context ?? undefined);

    // The plan they were on while answering: the last released one before this cycle's.
    const ipds = await prisma.iPD.findMany({
        where: { userId, cycleNumber: { lt: recal.cycleNumber }, state: { in: RELEASED_IPD_STATES } },
        orderBy: { version: 'desc' },
        take: 10,
        select: { state: true, clinicalEvaluation: true },
    });
    const previousStack = stackItems(pickLatestReleasedIpd(ipds)?.clinicalEvaluation).map((i) => ({
        name: asString(i.name),
        dosage: asString(i.dosage) || asString(i.dosagePerDay) || undefined,
    }));

    return {
        id: recal.id,
        cycleNumber: recal.cycleNumber,
        answers,
        flags,
        baseline: base?.questionnaire ?? {},
        snapshot: context
            ? buildRecalibrationSnapshot({ cycleNumber: recal.cycleNumber, answers, ctx: context, flags, previousStack })
            : null,
    };
}

/** Lay the recalibration over a questionnaire the pipeline built from onboarding answers. */
export function withRecalibration<T extends Record<string, unknown>>(
    questionnaire: T,
    pending: PipelineRecalibration,
): Record<string, unknown> {
    // The baseline already carries earlier months' changes; this month's go on top.
    const merged = applyRecalibrationOverlay({ ...questionnaire, ...pending.baseline }, pending.answers);
    return { ...merged, recalibration: pending.snapshot };
}

export type PipelineRecalibration = Awaited<ReturnType<typeof buildPipelineRecalibration>>;

/**
 * The stage vocabulary the admin list filters by.
 *
 * Journey status alone stops at "Month-1 Active" and then jumps to "Month-2 Active", which
 * hides the part of the month-2 renewal where people actually get stuck: the recalibration
 * questionnaire has opened and nothing has happened, or it is underway and waiting on us. Those
 * two gaps are the stages ops asked for, so this layer sits on top of journey status and splits
 * them out.
 *
 * It derives the same thing `getRecalibrationState` does, but for a whole list at once: that
 * function issues five queries per user, which is fine for one dashboard and not for 750 rows.
 */
import { startKeyOf, trackerPosition } from '@/lib/tracker/skipDays';
import { RECALIBRATION_OPENS_ON_DAY } from '@/lib/recalibration/constants';
import type { JourneyStatus } from '@/lib/journey/userJourneyStatus';

export const ADMIN_STAGES = [
    'LEADS',
    'ONBOARDED',
    'IPD_AWAITING_ADMIN',
    'PENDING_DOCTOR_APPROVAL',
    'READY_FOR_USER_RELEASE',
    'RELEASED_TO_USER',
    'OPS_IN_PROGRESS',
    'KIT_DISPATCHED',
    'MONTH_1_ACTIVE',
    'MONTH_2_RENEWAL_PENDING',
    'MONTH_2_RECALIBRATION_IN_PROGRESS',
    'MONTH_2_ACTIVE',
] as const;

export type AdminStage = (typeof ADMIN_STAGES)[number];

export const ADMIN_STAGE_LABELS: Record<AdminStage, string> = {
    LEADS: 'Leads',
    ONBOARDED: 'Onboarded',
    IPD_AWAITING_ADMIN: 'IPD Generated — Awaiting Admin review',
    PENDING_DOCTOR_APPROVAL: 'Pending Doctor Approval',
    READY_FOR_USER_RELEASE: 'Ready for User Release',
    RELEASED_TO_USER: 'Released to User',
    OPS_IN_PROGRESS: 'Ops in Progress',
    KIT_DISPATCHED: 'Kit Dispatched',
    MONTH_1_ACTIVE: 'Month 1 — Active',
    MONTH_2_RENEWAL_PENDING: 'Month 2 — Renewal Pending',
    MONTH_2_RECALIBRATION_IN_PROGRESS: 'Month 2 — Recalibration in Progress',
    MONTH_2_ACTIVE: 'Month 2 — Active',
};

export const ADMIN_STAGE_OPTIONS = [
    { value: '', label: 'All stages' },
    ...ADMIN_STAGES.map((s) => ({ value: s, label: ADMIN_STAGE_LABELS[s] })),
];

/** Journey statuses that map one-to-one onto a stage. */
const FROM_JOURNEY: Partial<Record<JourneyStatus, AdminStage>> = {
    LEADS: 'LEADS',
    // Signed up and through the questionnaire, nothing generated yet. The two blood-work
    // statuses in between keep their own journey labels rather than being folded in here —
    // "sample collected" is more use to ops than "onboarded".
    QAIRE_FILLED: 'ONBOARDED',
    IPD_GENERATED: 'IPD_AWAITING_ADMIN',
    ADMIN_APPROVED: 'PENDING_DOCTOR_APPROVAL',
    DOCTOR_APPROVED: 'READY_FOR_USER_RELEASE',
    RELEASED_TO_USER: 'RELEASED_TO_USER',
    OPS_IN_PROGRESS: 'OPS_IN_PROGRESS',
    DISPATCHED: 'KIT_DISPATCHED',
    MONTH_1_ACTIVE: 'MONTH_1_ACTIVE',
    MONTH_2_ACTIVE: 'MONTH_2_ACTIVE',
};

export type RecalPhase = 'locked' | 'open' | 'in_progress' | 'submitted' | 'released';

export interface RecalInput {
    /** Paid kit orders so far. The cycle being planned is this plus one. */
    paidKitCount: number;
    day1StartDate: Date | null;
    /** When the most recent paid kit was ordered, and when it reached them. */
    latestPaidAt: Date | null;
    latestDeliveredAt?: Date | null;
    /** Tracker skip dateKeys for this user. Skips push the running day out. */
    skips?: ReadonlySet<string>;
    /** Status of the Recalibration row for the cycle being planned, if one exists. */
    recalStatus?: string | null;
    /** True when an IPD for the cycle being planned already sits in a released state. */
    nextCycleReleased: boolean;
    /** Injected so a whole list shares one clock reading. */
    todayKey: string;
}

/**
 * When the kit the person is currently taking began — the same rule `currentKitStart` applies
 * in the recalibration service, kept in step with it.
 *
 * `day1StartDate` is overwritten on every Day 1 press, so it is the current kit's start only
 * once they have pressed it for the kit they are on. Until then it still points at the previous
 * kit. `Order.day1ConfirmedAt` is unset on a third of delivered kits, so delivery is the
 * fallback rather than that.
 */
function kitStart(input: RecalInput): Date | null {
    if (!input.latestPaidAt) return null;
    if (input.day1StartDate && startKeyOf(input.day1StartDate) >= startKeyOf(input.latestPaidAt)) {
        return input.day1StartDate;
    }
    return input.latestDeliveredAt ?? null;
}

/**
 * Same rules as `getRecalibrationState`, with every lookup passed in rather than queried, so a
 * list can derive this for everyone from a handful of flat queries.
 */
export function recalibrationPhase(input: RecalInput): { phase: RecalPhase; cycleNumber: number | null } {
    if (input.paidKitCount < 1) return { phase: 'locked', cycleNumber: null };
    const cycleNumber = input.paidKitCount + 1;

    // These two do not wait for the window: once the plan is out, or the questionnaire is
    // already submitted, the renewal is underway whatever day of the kit it is.
    if (input.nextCycleReleased) return { phase: 'released', cycleNumber };
    if (input.recalStatus === 'submitted') return { phase: 'submitted', cycleNumber };

    const start = kitStart(input);
    if (!start) return { phase: 'locked', cycleNumber };

    // Day of the kit they are on now — the tracker restarts with each kit, so the window is a
    // fixed day 21 of the current one, not a multiple of 30 from the original day 1.
    const { runningDay } = trackerPosition(startKeyOf(start), input.skips ?? new Set(), input.todayKey);
    if (runningDay >= RECALIBRATION_OPENS_ON_DAY) {
        return { phase: input.recalStatus ? 'in_progress' : 'open', cycleNumber };
    }
    return { phase: 'locked', cycleNumber };
}

/**
 * The stage a row belongs in.
 *
 * The month-2 split sits in front of the journey mapping because someone mid-renewal still
 * reads as "Month-1 Active" on the journey — they are, after all, still taking month 1. The
 * renewal is the thing ops needs to see, so it wins.
 *
 *   Renewal Pending         the questionnaire is open and untouched — nobody has started
 *   Recalibration in Progress  started, submitted, or the new plan is out awaiting payment
 *   Month 2 — Active        the next kit is paid for and running
 */
export function deriveAdminStage(
    journeyStatus: JourneyStatus,
    recal: { phase: RecalPhase } | null,
): AdminStage | null {
    if (journeyStatus !== 'MONTH_2_ACTIVE' && recal) {
        if (recal.phase === 'open') return 'MONTH_2_RENEWAL_PENDING';
        if (recal.phase === 'in_progress' || recal.phase === 'submitted' || recal.phase === 'released') {
            return 'MONTH_2_RECALIBRATION_IN_PROGRESS';
        }
    }
    return FROM_JOURNEY[journeyStatus] ?? null;
}

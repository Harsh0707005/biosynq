/**
 * Unified user journey statuses (admin-facing), derived from quiz + blood + IPD + orders.
 * Internal IPD.state / Order.status remain unchanged for clinical/ops pipelines.
 */

import { getAdminApproval } from '@/lib/ipd/adminApproval';

export const JOURNEY_STATUSES = [
    'LEADS',
    'QAIRE_FILLED',
    'BLOOD_WORK_SCHEDULED',
    'SAMPLE_COLLECTED',
    'IPD_GENERATED',
    'ADMIN_APPROVED',
    'DOCTOR_APPROVED',
    'RELEASED_TO_USER',
    'ONBOARDED',
    'OPS_IN_PROGRESS',
    'DISPATCHED',
    'MONTH_1_ACTIVE',
    'MONTH_2_ACTIVE',
    'DEACTIVATE',
] as const;

export type JourneyStatus = (typeof JOURNEY_STATUSES)[number];

export const JOURNEY_STATUS_LABELS: Record<JourneyStatus, string> = {
    LEADS: 'Leads',
    QAIRE_FILLED: "Q'aire filled",
    BLOOD_WORK_SCHEDULED: 'Blood work scheduled',
    SAMPLE_COLLECTED: 'Sample collected',
    IPD_GENERATED: 'IPD generated',
    ADMIN_APPROVED: 'Admin Approved',
    DOCTOR_APPROVED: 'Doctor Approved',
    RELEASED_TO_USER: 'Released to user',
    ONBOARDED: 'Onboarded',
    OPS_IN_PROGRESS: 'Ops in progress',
    DISPATCHED: 'Dispatched',
    MONTH_1_ACTIVE: 'Month-1 Active',
    MONTH_2_ACTIVE: 'Month-2 Active',
    DEACTIVATE: 'Deactivate',
};

export const JOURNEY_STATUS_COLORS: Record<JourneyStatus, string> = {
    LEADS: 'bg-slate-100 text-slate-600 border-slate-200',
    QAIRE_FILLED: 'bg-sky-50 text-sky-700 border-sky-200',
    BLOOD_WORK_SCHEDULED: 'bg-blue-50 text-blue-700 border-blue-200',
    SAMPLE_COLLECTED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    IPD_GENERATED: 'bg-violet-50 text-violet-700 border-violet-200',
    ADMIN_APPROVED: 'bg-amber-50 text-amber-700 border-amber-200',
    DOCTOR_APPROVED: 'bg-orange-50 text-orange-700 border-orange-200',
    RELEASED_TO_USER: 'bg-teal-50 text-teal-700 border-teal-200',
    ONBOARDED: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    OPS_IN_PROGRESS: 'bg-purple-50 text-purple-700 border-purple-200',
    DISPATCHED: 'bg-sky-100 text-sky-800 border-sky-200',
    MONTH_1_ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    MONTH_2_ACTIVE: 'bg-green-100 text-green-800 border-green-200',
    DEACTIVATE: 'bg-red-50 text-red-600 border-red-200',
};

export const JOURNEY_STATUS_OPTIONS = [
    { value: '', label: 'All statuses' },
    ...JOURNEY_STATUSES.map((s) => ({ value: s, label: JOURNEY_STATUS_LABELS[s] })),
];

const PAID_ORDER_STATUSES = new Set([
    'NEW',
    'IN_PROCESSING',
    'READY_FOR_PICKUP',
    'SHIPPED',
    'DELIVERED',
    'PRINTED',
    'PACKING',
    'QC_PASSED',
    'INVOICED',
    'ACTIVE',
    'completed',
    'processing',
    'dispatched',
    'delivered',
]);

export function isPaidOrderStatus(status: string): boolean {
    return PAID_ORDER_STATUSES.has(status);
}

export interface JourneyOrder {
    status: string;
    uvOrderId?: string | null;
    createdAt?: Date | string | null;
}

/**
 * Supplement-kit orders only. Blood-test bookings are paid through the same Order
 * table and also land on status 'NEW', so status alone cannot tell them apart —
 * only kit orders are assigned a uvOrderId (on Razorpay verification, or by admin
 * mark-paid). Without this gate a user who merely paid for blood work reads as
 * "Onboarded", and their first real kit order reads as "Month-2 Active".
 */
export function isKitOrder(order: JourneyOrder): boolean {
    return order.uvOrderId != null;
}

export function kitOrders<T extends JourneyOrder>(orders: readonly T[] | null | undefined): T[] {
    return (orders ?? []).filter(isKitOrder);
}

const OPS_IN_PROGRESS_STATUSES = new Set([
    'IN_PROCESSING',
    'READY_FOR_PICKUP',
    'PRINTED',
    'PACKING',
    'QC_PASSED',
    'INVOICED',
    'processing',
]);

const DISPATCHED_STATUSES = new Set(['SHIPPED', 'dispatched']);
const DELIVERED_STATUSES = new Set(['DELIVERED', 'delivered', 'ACTIVE']);

// Stages 3 and 4 describe blood work booked *with us* (a Thyrocare collection).
// A report the user or an admin uploaded themselves ('uploaded') has no sample
// collection of ours behind it, so it does not place the user on either stage.
// Stage 5 ("IPD generated") requires actual blood-work content to be present —
// file upload, lab results, extract, or labs on the IPD — not merely an IPD row.
const SAMPLE_COLLECTED_BLOOD = new Set([
    'sample_collected',
    'processing',
    'completed',
    'analyzed',
]);

const BLOOD_SCHEDULED = new Set(['scheduled', 'pending']);

const BOOKED_WITH_US_REPORT_TYPE = 'thyrocare';

const IPD_GENERATED_STATES = new Set([
    'STACK_GENERATED',
    'IPD_GENERATED',
    'DOCTOR_REVIEW',
    'ESCALATION_PENDING',
]);

const THREE_MONTHS_MS = 90 * 24 * 60 * 60 * 1000;

export interface JourneyBloodReport {
    status: string;
    reportType?: string | null;
    fileUrl?: string | null;
    results?: unknown;
    textualExtract?: string | null;
    createdAt?: Date | string | null;
    updatedAt?: Date | string | null;
}

/**
 * True when actual blood-work content exists for the user (self-upload file,
 * lab results, LLM extract, or labs already copied onto the IPD). Booking /
 * sample-collected alone does not count — those are earlier journey stages.
 */
export function hasBloodWorkPresent(
    bloodReports?: readonly JourneyBloodReport[] | null,
    labs?: unknown,
): boolean {
    const fromReports = (bloodReports ?? []).some(
        (br) =>
            br.fileUrl != null ||
            br.results != null ||
            (typeof br.textualExtract === 'string' && br.textualExtract.trim().length > 0),
    );
    if (fromReports) return true;
    const labsObj =
        labs && typeof labs === 'object' && !Array.isArray(labs)
            ? (labs as Record<string, unknown>)
            : null;
    return Boolean(labsObj && Object.keys(labsObj).length > 0);
}

export interface JourneyStatusInput {
    hasCompletedQuiz?: boolean;
    bloodStatus?: string | null;
    /** BloodReport.reportType — 'thyrocare' (booked with us) or 'uploaded' */
    bloodReportType?: string | null;
    /**
     * Actual blood-work content present (upload / results / IPD labs).
     * Required before "IPD generated" may be shown.
     */
    hasBloodWork?: boolean;
    ipdState?: string | null;
    /** clinicalEvaluation.adminApproved — released to doctor panel */
    adminApprovedForDoctors?: boolean;
    /** Kit orders only — pass through kitOrders() first, newest first preferred */
    orders?: JourneyOrder[];
    day1StartDate?: Date | string | null;
    /** Last meaningful activity for deactivate rule */
    lastActivityAt?: Date | string | null;
    now?: Date;
}

function toTime(v: Date | string | null | undefined): number | null {
    if (!v) return null;
    const t = new Date(v).getTime();
    return Number.isFinite(t) ? t : null;
}

function paidKitOrders(orders: JourneyStatusInput['orders']): JourneyOrder[] {
    return kitOrders(orders).filter((o) => isPaidOrderStatus(o.status));
}

/**
 * Derive the furthest journey status for a user from composed domain data.
 * Checks from latest stage downward so Month-2 beats Month-1, etc.
 */
export function deriveJourneyStatus(input: JourneyStatusInput): JourneyStatus {
    const now = input.now ?? new Date();
    const paid = paidKitOrders(input.orders);
    const statuses = paid.map((o) => o.status);
    const ipdState = input.ipdState ?? null;
    const blood = input.bloodStatus ?? null;
    const bookedWithUs = input.bloodReportType === BOOKED_WITH_US_REPORT_TYPE;

    const hasDelivered = statuses.some((s) => DELIVERED_STATUSES.has(s));
    const hasDispatched = statuses.some((s) => DISPATCHED_STATUSES.has(s) || DELIVERED_STATUSES.has(s));
    const hasOpsInProgress = statuses.some((s) => OPS_IN_PROGRESS_STATUSES.has(s));
    const hasPaid = paid.length > 0;

    // 14 — no response / activity for 3+ months
    const lastAt = toTime(input.lastActivityAt);
    if (lastAt != null && now.getTime() - lastAt > THREE_MONTHS_MS) {
        return 'DEACTIVATE';
    }

    // 13 — second paid kit order
    if (paid.length >= 2) return 'MONTH_2_ACTIVE';

    // 12 — kit delivered
    if (hasDelivered || input.day1StartDate) return 'MONTH_1_ACTIVE';

    // 11 — shipped
    if (hasDispatched) return 'DISPATCHED';

    // 10 — ops processing / ready for pickup
    if (hasOpsInProgress) return 'OPS_IN_PROGRESS';

    // 9 — paid (NEW)
    if (hasPaid) return 'ONBOARDED';

    // 8 — released to user (ADMIN_APPROVED / ACTIVE_CYCLE IPD)
    if (ipdState === 'ADMIN_APPROVED' || ipdState === 'ACTIVE_CYCLE') {
        return 'RELEASED_TO_USER';
    }

    // 7 — doctor approved
    if (ipdState === 'DOCTOR_APPROVED') return 'DOCTOR_APPROVED';

    // 6 — admin approved for doctor panel
    if (input.adminApprovedForDoctors) return 'ADMIN_APPROVED';

    // 5 — stack / IPD generated — only when blood work content is actually present.
    // Questionnaire-only / sample-collected IPDs must not jump here; schedule-path
    // users fall through to stages 3–4 until results (or an upload) land.
    if (ipdState && IPD_GENERATED_STATES.has(ipdState) && input.hasBloodWork) {
        return 'IPD_GENERATED';
    }

    // 4 — sample collected (Thyrocare collection done for us)
    if (bookedWithUs && blood && SAMPLE_COLLECTED_BLOOD.has(blood)) return 'SAMPLE_COLLECTED';

    // 3 — blood work scheduled with us
    if (bookedWithUs && blood && BLOOD_SCHEDULED.has(blood)) return 'BLOOD_WORK_SCHEDULED';

    // 2 — questionnaire done
    if (input.hasCompletedQuiz) return 'QAIRE_FILLED';

    // 1 — logged in / lead
    return 'LEADS';
}

export interface JourneyUserInput {
    hasCompletedQuiz?: boolean | null;
    /** User row timestamp — one of several activity signals for the deactivate rule */
    updatedAt?: Date | string | null;
    day1StartDate?: Date | string | null;
    /** All of the user's orders (kit + blood test); filtered down internally */
    orders?: readonly JourneyOrder[] | null;
    /** Latest blood report first — include fileUrl/results/textualExtract when available */
    bloodReports?: readonly JourneyBloodReport[] | null;
    /** Latest IPD version */
    ipd?: {
        state: string;
        clinicalEvaluation?: unknown;
        labs?: unknown;
        updatedAt?: Date | string | null;
    } | null;
    now?: Date;
}

function latestTime(...values: Array<Date | string | null | undefined>): Date | null {
    let best: number | null = null;
    for (const v of values) {
        const t = toTime(v);
        if (t != null && (best == null || t > best)) best = t;
    }
    return best == null ? null : new Date(best);
}

/**
 * Single entry point for every admin surface that shows a journey status.
 *
 * Each caller used to assemble the order filter and the "last activity" timestamp
 * itself, and they had drifted apart — the same user could read as one status in
 * the users list and another in the overview drill-down. Compose it here so the
 * inputs cannot diverge again.
 */
export function deriveJourneyStatusForUser(user: JourneyUserInput): JourneyStatus {
    const latestBlood = user.bloodReports?.[0] ?? null;
    const orders = user.orders ?? [];

    return deriveJourneyStatus({
        hasCompletedQuiz: user.hasCompletedQuiz ?? false,
        bloodStatus: latestBlood?.status ?? null,
        bloodReportType: latestBlood?.reportType ?? null,
        hasBloodWork: hasBloodWorkPresent(user.bloodReports, user.ipd?.labs),
        ipdState: user.ipd?.state ?? null,
        adminApprovedForDoctors: user.ipd
            ? getAdminApproval(user.ipd.clinicalEvaluation).adminApproved
            : false,
        orders: kitOrders(orders),
        day1StartDate: user.day1StartDate,
        lastActivityAt: latestTime(
            user.updatedAt,
            user.ipd?.updatedAt,
            latestBlood?.updatedAt,
            latestBlood?.createdAt,
            ...orders.map((o) => o.createdAt),
        ),
        ...(user.now ? { now: user.now } : {}),
    });
}

export function journeyStatusLabel(status: string): string {
    return JOURNEY_STATUS_LABELS[status as JourneyStatus] ?? status;
}

export function journeyStatusColor(status: string): string {
    return (
        JOURNEY_STATUS_COLORS[status as JourneyStatus] ??
        'bg-slate-100 text-slate-600 border-slate-200'
    );
}

/**
 * Journey statuses at or past admin "Release to User" (Release tab = RELEASED_TO_USER).
 * Later ops/onboarding stages imply the report was already released.
 * Pre-release (not in this set): LEADS … DOCTOR_APPROVED, plus DEACTIVATE.
 */
export const RELEASED_JOURNEY_STATUSES = new Set<JourneyStatus>([
    'RELEASED_TO_USER',
    'ONBOARDED',
    'OPS_IN_PROGRESS',
    'DISPATCHED',
    'MONTH_1_ACTIVE',
    'MONTH_2_ACTIVE',
]);

/** True when the user has been released (Release tab / post-release journey stages). */
export function isJourneyReleasedToUser(status: JourneyStatus): boolean {
    return RELEASED_JOURNEY_STATUSES.has(status);
}

/**
 * Where a status sits in the pipeline, for sorting. `JOURNEY_STATUSES` is already declared in
 * journey order, so its index is the rank. Sorting a status column alphabetically puts
 * "Admin Approved" above "Q'aire filled", which is backwards; this keeps a sorted list reading
 * as the funnel it is. Unknown values sort to the end.
 */
export function journeyStatusRank(status: string | null | undefined): number {
    const i = (JOURNEY_STATUSES as readonly string[]).indexOf(status ?? '');
    return i === -1 ? JOURNEY_STATUSES.length : i;
}

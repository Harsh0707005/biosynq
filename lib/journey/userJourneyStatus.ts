/**
 * Unified user journey statuses (admin-facing), derived from quiz + blood + IPD + orders.
 * Internal IPD.state / Order.status remain unchanged for clinical/ops pipelines.
 */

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

const SAMPLE_COLLECTED_BLOOD = new Set([
    'sample_collected',
    'processing',
    'completed',
    'analyzed',
    'uploaded',
]);

const BLOOD_SCHEDULED = new Set(['scheduled', 'pending']);

const IPD_GENERATED_STATES = new Set([
    'STACK_GENERATED',
    'IPD_GENERATED',
    'DOCTOR_REVIEW',
    'ESCALATION_PENDING',
]);

const THREE_MONTHS_MS = 90 * 24 * 60 * 60 * 1000;

export interface JourneyStatusInput {
    hasCompletedQuiz?: boolean;
    bloodStatus?: string | null;
    ipdState?: string | null;
    /** clinicalEvaluation.adminApproved — released to doctor panel */
    adminApprovedForDoctors?: boolean;
    /** Paid kit orders (uvOrderId present), newest first preferred */
    orders?: Array<{ status: string; createdAt?: Date | string | null }>;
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

function paidKitOrders(orders: JourneyStatusInput['orders']): Array<{ status: string; createdAt?: Date | string | null }> {
    return (orders ?? []).filter((o) => isPaidOrderStatus(o.status));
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

    // 5 — stack / IPD generated (after blood work path)
    if (ipdState && IPD_GENERATED_STATES.has(ipdState)) return 'IPD_GENERATED';

    // 4 — sample collected / blood uploaded & processing
    if (blood && SAMPLE_COLLECTED_BLOOD.has(blood)) return 'SAMPLE_COLLECTED';

    // 3 — blood work scheduled with us
    if (blood && BLOOD_SCHEDULED.has(blood)) return 'BLOOD_WORK_SCHEDULED';

    // 2 — questionnaire done
    if (input.hasCompletedQuiz) return 'QAIRE_FILLED';

    // 1 — logged in / lead
    return 'LEADS';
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

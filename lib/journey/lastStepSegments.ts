/**
 * Shared "user last step" bucketing used by the admin overview cards and by the
 * drill-down segment listing. Both must agree exactly, so the select shape, the
 * status → bucket mapping and the "reached at" timestamp all live here.
 */

import { Prisma } from '@prisma/client';
import { getAdminApproval } from '@/lib/ipd/adminApproval';
import {
    deriveJourneyStatus,
    isPaidOrderStatus,
    type JourneyStatus,
} from './userJourneyStatus';

export const LAST_STEP_KEYS = [
    'leads',
    'questionnaireFilled',
    'bloodWorkScheduled',
    'ipdDoctorApproval',
    'adminApproval',
    'releasedToUser',
    'paidUsers',
    'month1Users',
    'month2Users',
] as const;

export type LastStepKey = (typeof LAST_STEP_KEYS)[number];

export const LAST_STEP_LABELS: Record<LastStepKey, string> = {
    leads: 'Leads',
    questionnaireFilled: "Q'aire Filled",
    bloodWorkScheduled: 'BW Scheduled',
    ipdDoctorApproval: 'IPD / Doctor Approval',
    adminApproval: 'Admin Approval',
    releasedToUser: 'Released to User',
    paidUsers: 'Paid Users',
    month1Users: 'Month 1 Users',
    month2Users: 'Month 2 Users',
};

export function isLastStepKey(value: string): value is LastStepKey {
    return (LAST_STEP_KEYS as readonly string[]).includes(value);
}

export const lastStepUserSelect = {
    id: true,
    name: true,
    phoneNumber: true,
    email: true,
    uvPatientId: true,
    createdAt: true,
    updatedAt: true,
    hasCompletedQuiz: true,
    day1StartDate: true,
    orders: {
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { status: true, createdAt: true, uvOrderId: true },
    },
    bloodReports: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { status: true, createdAt: true, updatedAt: true },
    },
    ipds: {
        orderBy: { version: 'desc' },
        take: 1,
        select: { state: true, clinicalEvaluation: true, updatedAt: true },
    },
} satisfies Prisma.UserSelect;

export type LastStepUser = Prisma.UserGetPayload<{ select: typeof lastStepUserSelect }>;

function maxDate(...values: Array<Date | null | undefined>): Date | null {
    return values.reduce<Date | null>(
        (latest, value) => (!value || (latest && latest >= value) ? latest : value),
        null,
    );
}

function lastStepKeyForStatus(status: JourneyStatus): LastStepKey | null {
    switch (status) {
        case 'LEADS':
            return 'leads';
        case 'QAIRE_FILLED':
            return 'questionnaireFilled';
        case 'BLOOD_WORK_SCHEDULED':
            return 'bloodWorkScheduled';
        case 'SAMPLE_COLLECTED':
        case 'IPD_GENERATED':
        case 'DOCTOR_APPROVED':
            return 'ipdDoctorApproval';
        case 'ADMIN_APPROVED':
            return 'adminApproval';
        case 'RELEASED_TO_USER':
            return 'releasedToUser';
        case 'ONBOARDED':
        case 'OPS_IN_PROGRESS':
        case 'DISPATCHED':
            return 'paidUsers';
        case 'MONTH_1_ACTIVE':
            return 'month1Users';
        case 'MONTH_2_ACTIVE':
            return 'month2Users';
        case 'DEACTIVATE':
            return null;
    }
}

export interface UserLastStep {
    status: JourneyStatus;
    /** null for users that fall outside the nine overview buckets (deactivated). */
    key: LastStepKey | null;
    /** When the user landed on this step — drives the "last day / last 7 days" counts. */
    reachedAt: Date;
}

export function deriveUserLastStep(user: LastStepUser): UserLastStep {
    const latestBlood = user.bloodReports[0] ?? null;
    const latestIPD = user.ipds[0] ?? null;
    const kitOrders = user.orders.filter(
        (order) => order.uvOrderId != null || !['pending', 'failed', 'created'].includes(order.status),
    );
    const paidOrders = kitOrders.filter((order) => isPaidOrderStatus(order.status));

    const status = deriveJourneyStatus({
        hasCompletedQuiz: user.hasCompletedQuiz,
        bloodStatus: latestBlood?.status ?? null,
        ipdState: latestIPD?.state ?? null,
        adminApprovedForDoctors: latestIPD
            ? getAdminApproval(latestIPD.clinicalEvaluation).adminApproved
            : false,
        orders: kitOrders,
        day1StartDate: user.day1StartDate,
        lastActivityAt: maxDate(
            user.updatedAt,
            latestBlood?.updatedAt,
            latestIPD?.updatedAt,
            ...user.orders.map((order) => order.createdAt),
        ),
    });

    let reachedAt = user.createdAt;
    if (status === 'QAIRE_FILLED') reachedAt = user.updatedAt;
    if (status === 'BLOOD_WORK_SCHEDULED' || status === 'SAMPLE_COLLECTED') {
        reachedAt = latestBlood?.updatedAt ?? latestBlood?.createdAt ?? user.updatedAt;
    }
    if (['IPD_GENERATED', 'ADMIN_APPROVED', 'DOCTOR_APPROVED', 'RELEASED_TO_USER'].includes(status)) {
        reachedAt = latestIPD?.updatedAt ?? user.updatedAt;
    }
    if (['ONBOARDED', 'OPS_IN_PROGRESS', 'DISPATCHED'].includes(status)) {
        reachedAt = paidOrders[0]?.createdAt ?? user.updatedAt;
    }
    if (status === 'MONTH_1_ACTIVE') {
        reachedAt = user.day1StartDate ?? paidOrders[0]?.createdAt ?? user.updatedAt;
    }
    if (status === 'MONTH_2_ACTIVE') {
        reachedAt = paidOrders[0]?.createdAt ?? user.updatedAt;
    }

    return { status, key: lastStepKeyForStatus(status), reachedAt };
}

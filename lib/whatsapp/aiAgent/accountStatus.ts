/**
 * What the support agent knows about a person's progress, in plain words, and which files it may
 * send them.
 *
 * This is separate from their results. Where someone is in the journey (paid, blood work booked,
 * lab processing, plan under review or released) is theirs to know at any time, and not knowing it
 * is what made the agent contradict itself. Their scores, stack and price stay behind the release
 * gate in contextBuilder.
 *
 * "Released" here means the plan itself was released, the same rule the dashboard uses. It used to
 * come from the journey status, which reads as released as soon as a kit order is being packed, so
 * someone whose plan was still under review was told it was ready.
 */

import { prisma } from '@/lib/prisma/db';
import { ipdStateAllowsDashboard } from '@/lib/ipd/dashboardAccess';
import { getPlanBloodStep } from '@/lib/plan/bloodStep';
import { getIstClock } from '@/lib/time/ist';

export type SendableFileKey = 'blood_report' | 'health_report';

export type SendableFile = {
    key: SendableFileKey;
    label: string;
    /** Why it is available, for the model: what this file is. */
    description: string;
};

export type PlanStage = 'not_started' | 'being_prepared' | 'under_clinical_review' | 'released';

export type AccountStatus = {
    firstName: string | null;
    questionnaire: { firstHalfDone: boolean; secondHalfDone: boolean };
    packagePaid: boolean;
    bloodWork: {
        route: 'home_collection' | 'own_report' | 'not_chosen';
        stage: string;
        collectionDate: string | null;
        reportsUploadedByCustomer: number;
        labResults: string;
    };
    plan: { stage: PlanStage; releasedToCustomer: boolean; description: string };
    orders: Array<{ id: string | null; stage: string; placedOn: string | null; hasTracking: boolean }>;
};

const IPD_BEING_PREPARED = new Set(['DATA_CAPTURED']);

function isoDay(value: Date | null | undefined): string | null {
    return value ? getIstClock(value).dateKey : null;
}

export function describePlanStage(state: string | null | undefined): { stage: PlanStage; description: string } {
    if (ipdStateAllowsDashboard(state)) {
        return { stage: 'released', description: 'The plan has been released. It is on their dashboard.' };
    }
    if (!state) {
        return { stage: 'not_started', description: 'No plan has been started yet.' };
    }
    if (IPD_BEING_PREPARED.has(state)) {
        return {
            stage: 'being_prepared',
            description: 'Their answers are in. The plan is waiting on their blood work and remaining questions.',
        };
    }
    return {
        stage: 'under_clinical_review',
        description:
            'Their plan has been drafted and is with our clinical team for review. It is NOT released yet, so there is nothing for them to open or download.',
    };
}

function describeLabStatus(status: string | undefined, type: string | undefined): string {
    if (!status) return 'No lab report yet.';
    if (type === 'uploaded') return 'They uploaded their own report.';
    switch (status) {
        case 'pending':
        case 'scheduled':
            return 'Home collection is booked. The sample has not been collected yet.';
        case 'sample_collected':
            return 'The sample has been collected and is on its way to the lab.';
        case 'processing':
            return 'The lab is processing the sample. The report is NOT ready yet.';
        case 'completed':
        case 'analyzed':
            return 'The lab results are ready.';
        case 'cancelled':
            return 'The booking was cancelled.';
        default:
            return `Lab status: ${status}.`;
    }
}

function describeOrderStage(status: string): string {
    const s = status.toUpperCase();
    if (['NEW'].includes(s)) return 'Order placed, not yet in production.';
    if (['IN_PROCESSING', 'PRINTED', 'PACKING', 'QC_PASSED', 'INVOICED', 'READY_FOR_PICKUP'].includes(s)) {
        return 'Being prepared. Not dispatched yet.';
    }
    if (['SHIPPED', 'DISPATCHED'].includes(s)) return 'Dispatched and on its way.';
    if (['DELIVERED', 'ACTIVE'].includes(s)) return 'Delivered.';
    if (['CANCELLED', 'REFUNDED'].includes(s)) return `Order ${s.toLowerCase()}.`;
    return `Order status: ${status}.`;
}

export type AccountSnapshot = {
    status: AccountStatus;
    files: SendableFile[];
    released: boolean;
    ipdState: string | null;
};

export async function loadAccountSnapshot(userId: string): Promise<AccountSnapshot | null> {
    const [user, ipd, bloodReports, orders, step] = await Promise.all([
        prisma.user.findUnique({
            where: { id: userId },
            select: { name: true, hasCompletedQuizPart1: true, hasCompletedQuiz: true, hasCompletedQuizPart2: true },
        }),
        prisma.iPD.findFirst({ where: { userId }, orderBy: { version: 'desc' }, select: { state: true } }),
        prisma.bloodReport.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: { reportType: true, status: true, appointmentDate: true, fileUrl: true },
        }),
        prisma.order.findMany({
            where: { userId, uvOrderId: { not: null } },
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: { uvOrderId: true, status: true, createdAt: true, trackingNumber: true },
        }),
        getPlanBloodStep(userId).catch(() => null),
    ]);
    if (!user) return null;

    const plan = describePlanStage(ipd?.state);
    const lab = bloodReports.find((r) => r.reportType === 'thyrocare');
    const route: AccountStatus['bloodWork']['route'] =
        step?.bloodOption === 'thyrocare' || lab ? 'home_collection' : step?.bloodOption === 'upload' ? 'own_report' : 'not_chosen';

    let stage = 'Nothing arranged yet.';
    if (step) {
        switch (step.status) {
            case 'not_paid':
                stage = 'The package is not paid for yet, so blood work has not started.';
                break;
            case 'awaiting_schedule':
                stage = 'Paid for home collection. They still need to pick an address and slot.';
                break;
            case 'awaiting_upload':
                stage = 'Waiting for them to upload their own blood report.';
                break;
            case 'checking':
                stage = 'Their uploaded report is being read.';
                break;
            case 'markers_missing':
                stage = 'Their uploaded report is missing some markers the plan needs.';
                break;
            case 'unreadable':
                stage = 'We could not read their uploaded file. They need to upload it again.';
                break;
            case 'needs_confirmation':
                stage = 'Their uploaded report needs a confirmation from them (older, or in another name).';
                break;
            case 'report_accepted':
                stage = 'Their uploaded report has what the plan needs.';
                break;
            case 'scheduled':
                stage = 'Home collection is booked.';
                break;
        }
    }

    const collectedLab = lab && ['completed', 'analyzed'].includes(lab.status) && lab.fileUrl;
    const ownUpload = bloodReports.find((r) => r.reportType === 'uploaded' && r.fileUrl);
    const bloodFile = collectedLab ? lab : ownUpload;

    const files: SendableFile[] = [];
    if (bloodFile) {
        files.push({
            key: 'blood_report',
            label: 'Blood report',
            description: collectedLab
                ? 'Their lab blood report (the original file from the lab).'
                : 'The blood report they uploaded themselves.',
        });
    }
    if (plan.stage === 'released') {
        files.push({
            key: 'health_report',
            label: 'Health report',
            description: 'Their released Uveraa health report and plan as a PDF.',
        });
    }

    return {
        status: {
            firstName: user.name?.trim().split(/\s+/)[0] ?? null,
            questionnaire: {
                firstHalfDone: user.hasCompletedQuizPart1 || user.hasCompletedQuiz,
                secondHalfDone: user.hasCompletedQuizPart2 || user.hasCompletedQuiz,
            },
            packagePaid: Boolean(step?.paid),
            bloodWork: {
                route,
                stage,
                collectionDate: isoDay(lab?.appointmentDate ?? null),
                reportsUploadedByCustomer: step?.uploads.length ?? 0,
                labResults: describeLabStatus(lab?.status, lab?.reportType),
            },
            plan: { ...plan, releasedToCustomer: plan.stage === 'released' },
            orders: orders.map((o) => ({
                id: o.uvOrderId,
                stage: describeOrderStage(o.status),
                placedOn: isoDay(o.createdAt),
                hasTracking: Boolean(o.trackingNumber),
            })),
        },
        files,
        released: plan.stage === 'released',
        ipdState: ipd?.state ?? null,
    };
}

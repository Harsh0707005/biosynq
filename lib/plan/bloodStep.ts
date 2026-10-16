/**
 * Where someone stands in the blood-work step that sits between paying for the plan and the
 * rest of the questionnaire.
 *
 * The step is finished when we have markers on the way: either a home collection is booked,
 * or they uploaded a report that covers the markers the plan is built on. Part 2 of the
 * questionnaire waits for that, so this is the one place that decides it.
 */
import { prisma } from '@/lib/prisma/db';
import { PLAN_BLOOD_PRICE_INR } from '@/lib/plan/pricing';
import { parseStoredMarkerCheck, type MissingMarkerGroup } from '@/lib/blood-report/requiredMarkers';
import { MARKER_CHECK_TIMEOUT_MS } from '@/lib/blood-report/planMarkerCheck';
import { REPORT_STALE_DAYS } from '@/lib/blood-report/reportIdentity';
import { isPlanMarkerCheckEnabled } from '@/lib/blood-report/markerCheckFlag';

export type PlanBloodStepStatus =
    /** No paid plan order yet, so the step has not started. */
    | 'not_paid'
    /** They paid for collection; we still need the address and slot. */
    | 'awaiting_schedule'
    /** They paid for the package alone; we are waiting for their own report. */
    | 'awaiting_upload'
    /** A report is uploaded and we are reading it. */
    | 'checking'
    /** We read it and it does not carry everything the plan needs. */
    | 'markers_missing'
    /** We could not read the file at all. */
    | 'unreadable'
    /** It has the markers, but it is old or carries another name, so we ask before using it. */
    | 'needs_confirmation'
    /** Their report covers the markers. */
    | 'report_accepted'
    /** A home collection is booked. */
    | 'scheduled';

/** A report the person uploaded themselves. A person can have several. */
export interface PlanUploadedReport {
    id: string;
    uploadedAt: string;
    /** What they called the file, taken from the upload. */
    filename: string | null;
}

export interface PlanBloodStep {
    status: PlanBloodStepStatus;
    /** Every report they have uploaded, oldest first. All of them go into their plan. */
    uploads: PlanUploadedReport[];
    /** False while the automated marker check is switched off and reports are taken as uploaded. */
    markerCheckEnabled: boolean;
    /** True once markers are on the way, which is what unlocks Part 2. */
    ready: boolean;
    paid: boolean;
    /** What was actually charged across their paid plan orders (0 for a fully-discounted order). */
    amountPaid: number;
    /** What they chose at checkout, from the paid order. */
    bloodOption: 'thyrocare' | 'upload' | null;
    /** Collection window they picked on the plan page, if any. */
    collectionWindow: string | null;
    missing: MissingMarkerGroup[];
    markersRead: number;
    /** Name printed on the report, and whether it is the person we know. */
    nameOnReport: string | null;
    nameMatch: 'match' | 'mismatch' | 'unknown';
    /** When the report was taken, and how old that makes it. */
    reportDate: string | null;
    reportAgeDays: number | null;
    stale: boolean;
    /** How old a report may be before we ask about it, so the page can say the same number. */
    staleAfterDays: number;
    /** A stored report is waiting on a verdict, so reading it again is worth offering. */
    canRetryRead: boolean;
    /** Collection is already paid for when they chose it at checkout, or topped up later. */
    collectionPaid: boolean;
    topUpAmount: number;
    report: {
        id: string;
        reportType: string;
        status: string;
        requestedDate: string | null;
        requestedTime: string | null;
        collectionAddress: string | null;
    } | null;
}

/** Statuses that mean the order was actually paid for, matching the rest of the app. */
export const UNPAID_ORDER_STATUSES = ['pending', 'failed', 'created', 'expired'];

type PlanOrderSnapshot = {
    checkoutKind?: unknown;
    bloodOption?: unknown;
    collectionWindow?: unknown;
};

function filenameFromNotes(notes: string | null): string | null {
    const match = /^Uploaded file: (.+)$/m.exec(notes ?? '');
    return match ? match[1].trim() : null;
}

function readSnapshot(value: unknown): PlanOrderSnapshot | null {
    if (!value || typeof value !== 'object') return null;
    return value as PlanOrderSnapshot;
}

async function getPlanBloodStepCore(userId: string): Promise<Omit<PlanBloodStep, 'amountPaid'>> {
    const orders = await prisma.order.findMany({
        where: { userId, status: { notIn: UNPAID_ORDER_STATUSES } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, paidStackSnapshot: true, createdAt: true },
    });

    let bloodOption: 'thyrocare' | 'upload' | null = null;
    let collectionWindow: string | null = null;
    let collectionPaid = false;
    const paid = orders.length > 0;

    for (const order of orders) {
        const snapshot = readSnapshot(order.paidStackSnapshot);
        if (!snapshot) continue;
        if (snapshot.checkoutKind === 'blood_topup') {
            collectionPaid = true;
            continue;
        }
        if (snapshot.checkoutKind === 'flat_package' && bloodOption === null) {
            bloodOption = snapshot.bloodOption === 'thyrocare' ? 'thyrocare' : 'upload';
            collectionWindow =
                typeof snapshot.collectionWindow === 'string' ? snapshot.collectionWindow : null;
            if (bloodOption === 'thyrocare') collectionPaid = true;
        }
    }

    // An older kit order with no plan snapshot still counts as paid; they just never made the
    // blood choice on the plan page, so treat them as owing us a report.
    if (paid && bloodOption === null) bloodOption = 'upload';

    const booking = await prisma.bloodReport.findFirst({
        where: { userId, reportType: 'thyrocare', status: { not: 'cancelled' } },
        orderBy: { createdAt: 'desc' },
    });

    const uploadRows = await prisma.bloodReport.findMany({
        where: { userId, reportType: 'uploaded', status: { not: 'cancelled' } },
        orderBy: { createdAt: 'asc' },
        select: { id: true, createdAt: true, notes: true },
    });
    const uploads: PlanUploadedReport[] = uploadRows.map((row) => ({
        id: row.id,
        uploadedAt: row.createdAt.toISOString(),
        filename: filenameFromNotes(row.notes),
    }));
    const markerCheckEnabled = isPlanMarkerCheckEnabled();

    if (booking) {
        return {
            status: 'scheduled',
            uploads,
            markerCheckEnabled,
            ready: true,
            canRetryRead: false,
            nameOnReport: null,
            nameMatch: 'unknown',
            reportDate: null,
            reportAgeDays: null,
            stale: false,
            staleAfterDays: REPORT_STALE_DAYS,
            paid,
            bloodOption,
            collectionWindow,
            missing: [],
            markersRead: 0,
            collectionPaid: true,
            topUpAmount: PLAN_BLOOD_PRICE_INR,
            report: {
                id: booking.id,
                reportType: booking.reportType,
                status: booking.status,
                requestedDate: booking.requestedDate,
                requestedTime: booking.requestedTime,
                collectionAddress: booking.collectionAddress,
            },
        };
    }

    const upload = await prisma.bloodReport.findFirst({
        where: { userId, reportType: 'uploaded', status: { not: 'cancelled' } },
        orderBy: { createdAt: 'desc' },
    });

    const base = {
        uploads,
        markerCheckEnabled,
        paid,
        bloodOption,
        collectionWindow,
        collectionPaid,
        topUpAmount: PLAN_BLOOD_PRICE_INR,
        canRetryRead: Boolean(upload?.fileUrl && !upload?.markerCheck),
        nameOnReport: null,
        nameMatch: 'unknown' as const,
        reportDate: null,
        reportAgeDays: null,
        stale: false,
        staleAfterDays: REPORT_STALE_DAYS,
    };

    if (!paid) {
        return { ...base, status: 'not_paid', ready: false, missing: [], markersRead: 0, report: null };
    }

    if (!upload) {
        return {
            ...base,
            status: bloodOption === 'thyrocare' ? 'awaiting_schedule' : 'awaiting_upload',
            ready: false,
            missing: [],
            markersRead: 0,
            report: null,
        };
    }

    const report = {
        id: upload.id,
        reportType: upload.reportType,
        status: upload.status,
        requestedDate: upload.requestedDate,
        requestedTime: upload.requestedTime,
        collectionAddress: upload.collectionAddress,
    };

    // With the automated check off there is no verdict to wait for: the report is theirs to
    // upload and ours to read, and the team gets in touch if something is missing.
    if (!markerCheckEnabled) {
        return {
            ...base,
            status: 'report_accepted' as const,
            ready: true,
            missing: [],
            markersRead: 0,
            report,
        };
    }

    const check = parseStoredMarkerCheck(upload.markerCheck);
    if (!check) {
        // No verdict yet. It is only still being read for as long as a read can take; past that
        // the reader died with it, and the person needs to be told rather than left polling.
        const waiting = Date.now() - upload.updatedAt.getTime();
        const status = waiting > MARKER_CHECK_TIMEOUT_MS ? 'unreadable' : 'checking';
        return { ...base, status, ready: false, missing: [], markersRead: 0, report };
    }
    if (check.ok) {
        const verdict = {
            ...base,
            missing: [],
            markersRead: check.markersRead,
            report,
            nameOnReport: check.nameOnReport ?? null,
            nameMatch: check.nameMatch ?? ('unknown' as const),
            reportDate: check.reportDate ?? null,
            reportAgeDays: check.reportAgeDays ?? null,
            stale: check.stale === true,
        };

        // An old report or someone else's name is theirs to judge, not ours to refuse. We ask
        // once; after that the report stands.
        const needsAsking =
            !check.confirmedAt && (verdict.stale || verdict.nameMatch === 'mismatch');

        return needsAsking
            ? { ...verdict, status: 'needs_confirmation' as const, ready: false }
            : { ...verdict, status: 'report_accepted' as const, ready: true };
    }
    return {
        ...base,
        // Nothing read at all means the file could not be opened, which needs different wording
        // from a report that is simply missing panels.
        status: check.markersRead === 0 ? 'unreadable' : 'markers_missing',
        ready: false,
        missing: check.missing,
        markersRead: check.markersRead,
        report,
        nameOnReport: check.nameOnReport ?? null,
        nameMatch: check.nameMatch ?? ('unknown' as const),
        reportDate: check.reportDate ?? null,
        reportAgeDays: check.reportAgeDays ?? null,
        stale: check.stale === true,
    };
}

export async function getPlanBloodStep(userId: string): Promise<PlanBloodStep> {
    const [core, charged] = await Promise.all([
        getPlanBloodStepCore(userId),
        prisma.order.aggregate({
            where: { userId, status: { notIn: UNPAID_ORDER_STATUSES } },
            _sum: { amount: true },
        }),
    ]);
    return { ...core, amountPaid: charged._sum.amount ?? 0 };
}

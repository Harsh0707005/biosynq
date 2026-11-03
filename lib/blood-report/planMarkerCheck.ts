/**
 * Read an uploaded report and record whether it covers the markers the plan needs.
 *
 * Reading means two LLM passes (transcribe, then pull the markers out), which together run far
 * longer than a proxy will hold a request open. So this never runs inside the upload request:
 * the upload stores the file and returns, this runs after it, and the page polls the result.
 */
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import {
    ensureBloodReportTextExtract,
    saveBloodReportTextExtractFromBytes,
} from '@/lib/blood-report/bloodReportContext';
import { parseBloodReportToLabs } from '@/lib/blood-report/parseBloodReportToLabs';
import { checkRequiredMarkers, type MarkerCheckResult } from '@/lib/blood-report/requiredMarkers';
import {
    compareReportName,
    extractReportIdentity,
    isReportStale,
    reportAgeInDays,
} from '@/lib/blood-report/reportIdentity';
import { sendBloodReportMarkersMissingEmail } from '@/lib/email/bloodReportCheckEmails';
import { enqueueAndDispatch } from '@/lib/ipd/worker';
import { notifyAdminsBloodReportUploaded } from '@/lib/whatsapp/journey/adminMessages';
import { notifyBloodReportChecked } from '@/lib/whatsapp/journey/bloodReportMessages';

/**
 * A report that has been sitting unchecked for longer than this is treated as unread rather
 * than still in progress: the page would otherwise poll forever if the server restarted
 * mid-read.
 */
export const MARKER_CHECK_TIMEOUT_MS = 6 * 60 * 1000;

/** Leaves room for both passes while still finishing well inside the stale window above. */
const READ_BUDGET_MS = 5 * 60 * 1000;

function timeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    return Promise.race([
        promise,
        new Promise<T>((_, reject) =>
            setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms),
        ),
    ]);
}

export async function runPlanMarkerCheck(input: {
    userId: string;
    reportId: string;
    /** The freshly uploaded file. Left out when picking up a report already in storage. */
    bytes?: Buffer;
    contentType?: string;
    filename?: string;
}): Promise<MarkerCheckResult> {
    let markers: Array<{ name?: unknown }> | null = null;
    let identity: { nameOnReport: string | null; reportDate: string | null } = {
        nameOnReport: null,
        reportDate: null,
    };

    try {
        // Transcribe the bytes we were handed, or pick up where an interrupted read left off:
        // ensureBloodReportTextExtract returns the stored transcription when there is one.
        const text = await timeout(
            input.bytes
                ? saveBloodReportTextExtractFromBytes({
                      reportId: input.reportId,
                      bytes: input.bytes,
                      contentType: input.contentType || 'application/octet-stream',
                      filename: input.filename || 'blood-report',
                  })
                : ensureBloodReportTextExtract(input.reportId),
            READ_BUDGET_MS,
            'blood report transcription',
        );

        if (text) {
            const user = await prisma.user.findUnique({
                where: { id: input.userId },
                select: { gender: true, age: true },
            });
            // Markers and header facts are independent reads, so neither waits on the other.
            const [parsed, read] = await Promise.all([
                timeout(
                    parseBloodReportToLabs(text, {
                        reportId: input.reportId,
                        patientGender: user?.gender ?? null,
                        patientAge: user?.age ?? null,
                    }),
                    READ_BUDGET_MS,
                    'blood report marker parse',
                ),
                timeout(extractReportIdentity(text), READ_BUDGET_MS, 'blood report header read')
                    .catch((err) => {
                        // Missing header facts must not cost them a report that has the markers.
                        console.error('[planMarkerCheck] could not read the report header:', err);
                        return { nameOnReport: null, reportDate: null };
                    }),
            ]);
            markers = parsed;
            identity = read;
        }
    } catch (error) {
        // A failed read is a report we could not check, which the page words as unreadable.
        console.error('[planMarkerCheck] could not read report:', error);
    }

    const account = await prisma.user.findUnique({
        where: { id: input.userId },
        select: { name: true },
    });

    const check: MarkerCheckResult = {
        ...checkRequiredMarkers(markers),
        nameOnReport: identity.nameOnReport,
        nameMatch: compareReportName(identity.nameOnReport, account?.name),
        reportDate: identity.reportDate,
        reportAgeDays: reportAgeInDays(identity.reportDate),
        stale: isReportStale(identity.reportDate),
        confirmedAt: null,
    };

    await prisma.bloodReport.update({
        where: { id: input.reportId },
        data: { markerCheck: check as unknown as Prisma.InputJsonValue },
    });

    // One message for the whole verdict — accepted, markers missing, stale, or the wrong name.
    // Not awaited: the customer's WhatsApp must not hold up the plan rebuild below.
    void notifyBloodReportChecked({ userId: input.userId, reportId: input.reportId, check });

    if (check.ok) {
        const user = await prisma.user.findUnique({
            where: { id: input.userId },
            select: { name: true, phoneNumber: true, whatsappNumber: true },
        });
        void notifyAdminsBloodReportUploaded({
            userId: input.userId,
            patientName: user?.name || 'Unknown patient',
            patientPhone: user?.phoneNumber || user?.whatsappNumber || null,
            filename: input.filename || 'Blood report',
        });

        const ipd = await prisma.iPD.findFirst({
            where: { userId: input.userId },
            orderBy: { version: 'desc' },
            select: { id: true },
        });
        if (ipd) {
            enqueueAndDispatch({
                userId: input.userId,
                ipdId: ipd.id,
                triggeredBy: 'admin',
            }).catch((err) => console.error('[planMarkerCheck] IPD regen enqueue failed:', err));
        }
    } else {
        await sendBloodReportMarkersMissingEmail({
            userId: input.userId,
            missing: check.missing,
            readable: check.markersRead > 0,
        });
    }

    return check;
}

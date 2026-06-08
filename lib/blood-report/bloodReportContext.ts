import { prisma } from '@/lib/prisma/db';
import { extractBloodReportTextFromFile } from '@/lib/blood-report/extractBloodReportText';
import { downloadFromS3, isStoredS3Key } from '@/lib/storage/s3';

export type BloodReportContext = {
    reportId: string | null;
    labs: Record<string, unknown> | null;
    bloodReportText: string | null;
    hasBloodData: boolean;
};

function contentTypeFromKey(key: string): string {
    const lower = key.toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    return 'image/jpeg';
}

function filenameFromKey(key: string): string {
    const parts = key.split('/');
    return parts[parts.length - 1] || 'blood-report';
}

/**
 * Run LLM transcription for a report if missing. Persists to BloodReport.textualExtract.
 */
export async function ensureBloodReportTextExtract(reportId: string): Promise<string | null> {
    const report = await prisma.bloodReport.findUnique({ where: { id: reportId } });
    if (!report) return null;

    if (report.textualExtract?.trim()) {
        return report.textualExtract.trim();
    }

    const fileUrl = report.fileUrl;
    if (!fileUrl || !isStoredS3Key(fileUrl)) {
        return null;
    }

    try {
        const bytes = await downloadFromS3(fileUrl);
        const contentType = contentTypeFromKey(fileUrl);
        const text = await extractBloodReportTextFromFile({
            bytes,
            contentType,
            filename: filenameFromKey(fileUrl),
        });

        if (!text) return null;

        await prisma.bloodReport.update({
            where: { id: reportId },
            data: {
                textualExtract: text,
                textualExtractAt: new Date(),
            },
        });

        return text;
    } catch (err) {
        console.error(`[BloodReportContext] Extraction failed for report ${reportId}:`, err);
        return null;
    }
}

/**
 * Extract and store text immediately after upload when bytes are already in memory.
 */
export async function saveBloodReportTextExtractFromBytes(params: {
    reportId: string;
    bytes: Buffer;
    contentType: string;
    filename?: string;
}): Promise<string | null> {
    const text = await extractBloodReportTextFromFile(params);
    if (!text) return null;

    await prisma.bloodReport.update({
        where: { id: params.reportId },
        data: {
            textualExtract: text,
            textualExtractAt: new Date(),
        },
    });

    return text;
}

function reportHasExtractableFile(fileUrl: string | null | undefined): boolean {
    if (!fileUrl?.trim()) return false;
    return isStoredS3Key(fileUrl);
}

function buildContextFromReport(report: {
    id: string;
    results: unknown;
    textualExtract: string | null;
}): Omit<BloodReportContext, 'reportId'> & { reportId: string } {
    const bloodReportText = report.textualExtract?.trim() || null;
    const labs =
        report.results && typeof report.results === 'object' && !Array.isArray(report.results)
            ? (report.results as Record<string, unknown>)
            : null;
    const hasBloodData = Boolean(
        (labs && Object.keys(labs).length > 0) || (bloodReportText && bloodReportText.length > 0),
    );
    return { reportId: report.id, labs, bloodReportText, hasBloodData };
}

/**
 * If the latest blood report has a file but no transcription, extract first (awaited).
 * Call this immediately before IPD generation / regenerate.
 */
export async function prepareBloodReportForIpdGeneration(userId: string): Promise<BloodReportContext> {
    const report = await prisma.bloodReport.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
    });

    if (!report) {
        return { reportId: null, labs: null, bloodReportText: null, hasBloodData: false };
    }

    const needsExtract =
        !report.textualExtract?.trim() && reportHasExtractableFile(report.fileUrl);

    if (needsExtract) {
        console.log(
            `[BloodReport] Report ${report.id} has file but no transcription — extracting before IPD...`,
        );
        const text = await ensureBloodReportTextExtract(report.id);
        if (text) {
            console.log(`[BloodReport] Transcription ready (${text.length} chars) for report ${report.id}`);
            return buildContextFromReport({ ...report, textualExtract: text });
        }
        console.warn(`[BloodReport] Transcription failed for report ${report.id} — IPD will proceed without blood text`);
    }

    return buildContextFromReport(report);
}

/**
 * Latest blood report for a user with labs JSON and/or LLM textual extract.
 * Ensures textual extract exists when an S3 file is present.
 */
export async function getBloodReportContextForUser(
    userId: string,
    options?: { ensureExtract?: boolean },
): Promise<BloodReportContext> {
    if (options?.ensureExtract !== false) {
        return prepareBloodReportForIpdGeneration(userId);
    }

    const report = await prisma.bloodReport.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
    });

    if (!report) {
        return { reportId: null, labs: null, bloodReportText: null, hasBloodData: false };
    }

    return buildContextFromReport(report);
}

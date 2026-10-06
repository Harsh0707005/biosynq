import { prisma } from '@/lib/prisma/db';
import { extractBloodReportTextFromFile } from '@/lib/blood-report/extractBloodReportText';
import { downloadFromS3, isStoredS3Key } from '@/lib/storage/s3';

export type BloodReportContext = {
    /** The newest report that contributed, kept for callers that need one id. */
    reportId: string | null;
    /** Every report that contributed. A person can have several. */
    reportIds: string[];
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

type ReportRow = {
    id: string;
    reportType: string;
    results: unknown;
    textualExtract: string | null;
    createdAt: Date;
};

const EMPTY_CONTEXT: BloodReportContext = {
    reportId: null,
    reportIds: [],
    labs: null,
    bloodReportText: null,
    hasBloodData: false,
};

function asLabs(results: unknown): Record<string, unknown> | null {
    return results && typeof results === 'object' && !Array.isArray(results)
        ? (results as Record<string, unknown>)
        : null;
}

/**
 * One context from every report a person has.
 *
 * Someone can hold a lipid panel from one lab and a thyroid panel from another, plus a home
 * collection, and the plan has to see all of it. Structured values merge oldest to newest, so a
 * newer reading of the same marker wins; transcriptions are kept side by side, labelled, so the
 * engines read each report as the separate document it is.
 */
export function buildContextFromReports(reports: ReportRow[]): BloodReportContext {
    const ordered = [...reports].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

    let labs: Record<string, unknown> | null = null;
    for (const report of ordered) {
        const own = asLabs(report.results);
        if (own && Object.keys(own).length > 0) labs = { ...(labs ?? {}), ...own };
    }

    const withText = ordered.filter((r) => r.textualExtract?.trim());
    const bloodReportText =
        withText.length === 0
            ? null
            : withText.length === 1
              ? withText[0].textualExtract!.trim()
              : withText
                    .map(
                        (r, i) =>
                            `=== Blood report ${i + 1} of ${withText.length} (${r.reportType}, ${r.createdAt
                                .toISOString()
                                .slice(0, 10)}) ===\n${r.textualExtract!.trim()}`,
                    )
                    .join('\n\n');

    const hasBloodData = Boolean(
        (labs && Object.keys(labs).length > 0) || (bloodReportText && bloodReportText.length > 0),
    );
    const contributing = ordered.filter(
        (r) => (asLabs(r.results) && Object.keys(asLabs(r.results)!).length > 0) || r.textualExtract?.trim(),
    );
    const newest = (contributing.length ? contributing : ordered)[(contributing.length ? contributing : ordered).length - 1];

    return {
        reportId: newest?.id ?? null,
        reportIds: contributing.map((r) => r.id),
        labs,
        bloodReportText,
        hasBloodData,
    };
}

async function loadReports(userId: string): Promise<
    Array<ReportRow & { fileUrl: string | null }>
> {
    return prisma.bloodReport.findMany({
        where: { userId, status: { not: 'cancelled' } },
        orderBy: { createdAt: 'asc' },
        select: {
            id: true,
            reportType: true,
            results: true,
            textualExtract: true,
            createdAt: true,
            fileUrl: true,
        },
    });
}

/**
 * Every blood report for a user, transcribed where a file has no transcription yet (awaited).
 * Call this immediately before IPD generation / regenerate.
 */
export async function prepareBloodReportForIpdGeneration(userId: string): Promise<BloodReportContext> {
    const reports = await loadReports(userId);
    if (reports.length === 0) return EMPTY_CONTEXT;

    for (const report of reports) {
        if (report.textualExtract?.trim() || !reportHasExtractableFile(report.fileUrl)) continue;
        console.log(`[BloodReport] Report ${report.id} has file but no transcription — extracting before IPD...`);
        const text = await ensureBloodReportTextExtract(report.id);
        if (text) {
            report.textualExtract = text;
            console.log(`[BloodReport] Transcription ready (${text.length} chars) for report ${report.id}`);
        } else {
            console.warn(`[BloodReport] Transcription failed for report ${report.id} — IPD will proceed without its text`);
        }
    }

    return buildContextFromReports(reports);
}

/**
 * Every blood report for a user, as stored (labs JSON and/or LLM textual extract).
 * Transcribes any file that has none unless ensureExtract is false.
 */
export async function getBloodReportContextForUser(
    userId: string,
    options?: { ensureExtract?: boolean },
): Promise<BloodReportContext> {
    if (options?.ensureExtract !== false) {
        return prepareBloodReportForIpdGeneration(userId);
    }
    const reports = await loadReports(userId);
    return reports.length === 0 ? EMPTY_CONTEXT : buildContextFromReports(reports);
}

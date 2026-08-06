import { prisma } from '@/lib/prisma/db';

export interface StoredUserReportHtml {
    htmlContent: string;
    templateVersion: number;
    userName: string;
    filenameBase: string;
}

/**
 * Same health-report HTML the admin IPD "Health report" tab downloads from
 * `/api/admin/ipd/[id]/user-report/download`.
 */
export async function getStoredUserReportHtml(userId: string): Promise<StoredUserReportHtml | null> {
    const [user, report] = await Promise.all([
        prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
        prisma.healthReport.findFirst({
            where: { userId },
            orderBy: { createdAt: 'desc' },
            select: { nutrientPlan: true },
        }),
    ]);

    const np = report?.nutrientPlan as Record<string, unknown> | null;
    const userReport = (np?.userReport ?? null) as {
        htmlContent?: string;
        templateVersion?: number;
        pdfUrl?: string;
        pdfFilename?: string;
    } | null;

    let htmlContent = userReport?.htmlContent;
    const templateVersion = userReport?.templateVersion ?? 1;
    if (htmlContent && templateVersion < 4) htmlContent = undefined;
    if (!htmlContent) return null;

    const userName = user?.name ?? 'User';
    const filenameBase = userName.replace(/[^a-zA-Z0-9_\- ]/g, '').replace(/\s+/g, '_') || 'User';

    return { htmlContent, templateVersion, userName, filenameBase };
}

export function readStoredUserReportPdfMeta(nutrientPlan: unknown): {
    pdfUrl: string | null;
    pdfFilename: string | null;
} {
    const np = nutrientPlan as Record<string, unknown> | null;
    const userReport = (np?.userReport ?? null) as { pdfUrl?: string; pdfFilename?: string } | null;
    return {
        pdfUrl: typeof userReport?.pdfUrl === 'string' ? userReport.pdfUrl : null,
        pdfFilename: typeof userReport?.pdfFilename === 'string' ? userReport.pdfFilename : null,
    };
}

import { prisma } from '@/lib/prisma/db';
import { getStoredUserReportHtml } from '@/lib/ipd/getStoredUserReportHtml';
import { htmlToPdfBuffer } from '@/lib/ipd/htmlToPdf';
import {
    buildMediaKey,
    getMediaPublicUrl,
    isS3Configured,
    uploadToS3,
} from '@/lib/storage/s3';
import { logAppError } from '@/lib/logging/appErrorLog';

export interface PublishedUserReportPdf {
    url: string;
    filename: string;
}

/**
 * Convert the IPD Health-report HTML → PDF, upload to S3, and persist `pdfUrl`
 * on the stored userReport so WhatsApp + admin download share the same file.
 */
export async function publishUserReportPdf(userId: string): Promise<PublishedUserReportPdf | null> {
    if (!isS3Configured()) {
        logAppError('user_report.pdf.s3', new Error('S3 is not configured'), { userId });
        return null;
    }

    const stored = await getStoredUserReportHtml(userId);
    if (!stored) {
        logAppError('user_report.pdf.missing_html', new Error('No stored health report HTML'), { userId });
        return null;
    }

    let pdfBytes: Buffer;
    try {
        pdfBytes = await htmlToPdfBuffer(stored.htmlContent);
    } catch (err) {
        logAppError('user_report.pdf.render', err, { userId });
        return null;
    }

    const filename = `Uveraa_Health_Report_${stored.filenameBase}.pdf`;
    const key = buildMediaKey(filename);

    try {
        await uploadToS3({
            key,
            body: pdfBytes,
            contentType: 'application/pdf',
        });
    } catch (err) {
        logAppError('user_report.pdf.upload', err, { userId, key });
        return null;
    }

    const url = getMediaPublicUrl(key);

    // Persist on the HealthReport row so admin download can serve the same PDF.
    const report = await prisma.healthReport.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { id: true, nutrientPlan: true },
    });
    if (report) {
        const np = (report.nutrientPlan as Record<string, unknown> | null) ?? {};
        const userReport = {
            ...((np.userReport as Record<string, unknown> | null) ?? {}),
            pdfUrl: url,
            pdfFilename: filename,
            pdfGeneratedAt: new Date().toISOString(),
        };
        await prisma.healthReport.update({
            where: { id: report.id },
            data: {
                nutrientPlan: JSON.parse(JSON.stringify({ ...np, userReport })),
            },
        });
    }

    return { url, filename };
}

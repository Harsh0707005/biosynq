/**
 * Sends a customer their own files over WhatsApp, on request.
 *
 * The agent can only ask for a key that accountStatus put in this turn's list of available files,
 * and every file is looked up here from the customer's own records. The model never supplies a
 * URL, so it cannot send anything that was not already theirs.
 */

import { prisma } from '@/lib/prisma/db';
import { buildUserHealthReportPdf } from '@/lib/ipd/buildUserHealthReportPdf';
import { getPresignedDownloadUrl, isStoredS3Key, uploadToS3 } from '@/lib/storage/s3';
import { sendWhatsAppDocumentMessage } from '@/lib/whatsapp/sendWhatsapp';
import type { SendableFileKey } from '@/lib/whatsapp/aiAgent/accountStatus';

const LINK_TTL_SECONDS = 24 * 3600;

type Resolved = { url: string; filename: string; caption: string };

function filenameFromKey(key: string, fallback: string): string {
    const last = key.split('/').pop() ?? '';
    // Stored keys carry a timestamp prefix; the customer only needs a readable name.
    const cleaned = last.replace(/^\d{10,}[-_]/, '').trim();
    return cleaned || fallback;
}

async function resolveBloodReport(userId: string): Promise<Resolved | null> {
    const rows = await prisma.bloodReport.findMany({
        where: { userId, fileUrl: { not: null } },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { reportType: true, status: true, fileUrl: true },
    });
    const row =
        rows.find((r) => r.reportType === 'thyrocare' && ['completed', 'analyzed'].includes(r.status)) ??
        rows.find((r) => r.reportType === 'uploaded');
    if (!row?.fileUrl) return null;

    const url = isStoredS3Key(row.fileUrl)
        ? await getPresignedDownloadUrl(row.fileUrl, LINK_TTL_SECONDS)
        : row.fileUrl;
    if (!/^https?:\/\//i.test(url)) return null;
    return {
        url,
        filename: filenameFromKey(row.fileUrl, 'Blood-report.pdf'),
        caption: 'Your blood report',
    };
}

async function resolveHealthReport(userId: string): Promise<Resolved | null> {
    const pdf = await buildUserHealthReportPdf(userId);
    if (!pdf) return null;
    const key = `whatsapp-files/${userId}/${Date.now()}-${pdf.filename}`;
    await uploadToS3({ key, body: pdf.bytes, contentType: 'application/pdf' });
    return {
        url: await getPresignedDownloadUrl(key, LINK_TTL_SECONDS),
        filename: pdf.filename,
        caption: 'Your Uveraa health report',
    };
}

export type SendFilesResult = { sent: SendableFileKey[]; failed: SendableFileKey[] };

export async function sendCustomerFiles(input: {
    userId: string;
    waPhoneNumber: string;
    keys: SendableFileKey[];
}): Promise<SendFilesResult> {
    const sent: SendableFileKey[] = [];
    const failed: SendableFileKey[] = [];

    for (const key of input.keys) {
        try {
            const resolved =
                key === 'blood_report' ? await resolveBloodReport(input.userId) : await resolveHealthReport(input.userId);
            if (!resolved) {
                failed.push(key);
                continue;
            }
            const result = await sendWhatsAppDocumentMessage(
                input.waPhoneNumber,
                resolved.url,
                { filename: resolved.filename, caption: resolved.caption },
                { source: 'AUTOMATION' },
            );
            (result.success ? sent : failed).push(key);
        } catch (error) {
            console.error('[whatsapp:aiAgent] send file failed', key, error);
            failed.push(key);
        }
    }
    return { sent, failed };
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { getStoredUserReportHtml, readStoredUserReportPdfMeta } from '@/lib/ipd/getStoredUserReportHtml';
import { publishUserReportPdf } from '@/lib/ipd/publishUserReportPdf';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

async function getIpdUser(id: string) {
    const ipd = await prisma.iPD.findUnique({
        where: { id },
        select: { userId: true, user: { select: { name: true } } },
    });
    return ipd ? { userId: ipd.userId, name: ipd.user?.name } : null;
}

// GET — download the patient health report as PDF (same file WhatsApp sends).
// Falls back to HTML only if PDF conversion is unavailable.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const ipdUser = await getIpdUser(id);
    if (!ipdUser) return NextResponse.json({ error: 'IPD not found' }, { status: 404 });

    const report = await prisma.healthReport.findFirst({
        where: { userId: ipdUser.userId },
        orderBy: { createdAt: 'desc' },
        select: { nutrientPlan: true },
    });

    const storedHtml = await getStoredUserReportHtml(ipdUser.userId);
    if (!storedHtml) {
        return NextResponse.json({ error: 'No user health report generated yet' }, { status: 404 });
    }

    const existingPdf = readStoredUserReportPdfMeta(report?.nutrientPlan);
    let pdfUrl = existingPdf.pdfUrl;
    let pdfFilename = existingPdf.pdfFilename ?? `Uveraa_Health_Report_${storedHtml.filenameBase}.pdf`;

    if (!pdfUrl) {
        const published = await publishUserReportPdf(ipdUser.userId);
        if (published) {
            pdfUrl = published.url;
            pdfFilename = published.filename;
        }
    }

    if (pdfUrl) {
        // Redirect to the public S3 object — same asset WhatsApp attaches.
        return NextResponse.redirect(pdfUrl, 302);
    }

    // Fallback: HTML (legacy), if Chromium/S3 conversion failed.
    return new NextResponse(storedHtml.htmlContent, {
        headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Disposition': `attachment; filename="Uveraa_Health_Report_${storedHtml.filenameBase}.html"`,
        },
    });
}

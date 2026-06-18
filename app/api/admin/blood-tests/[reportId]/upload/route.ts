import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { uploadBloodReportToS3, validateBloodReportFile } from '@/lib/storage/bloodReportUpload';
import { isS3Configured } from '@/lib/storage/s3';
import { saveBloodReportTextExtractFromBytes } from '@/lib/blood-report/bloodReportContext';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ reportId: string }> },
) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { reportId } = await params;

    if (!isS3Configured()) {
        return NextResponse.json({ error: 'File storage is not configured.' }, { status: 503 });
    }

    const report = await prisma.bloodReport.findUnique({
        where: { id: reportId },
        select: {
            id: true,
            userId: true,
            user: { select: { name: true, phoneNumber: true, whatsappNumber: true } },
        },
    });
    if (!report) {
        return NextResponse.json({ error: 'Blood report not found' }, { status: 404 });
    }

    const formData = await req.formData();
    const fileEntry = formData.get('file');
    if (!fileEntry || typeof fileEntry === 'string') {
        return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
    }

    const file = fileEntry as File;
    const contentType = file.type || 'application/octet-stream';
    const bytes = Buffer.from(await file.arrayBuffer());

    const validationError = validateBloodReportFile({ contentType, size: bytes.length });
    if (validationError) {
        return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const storageKey = await uploadBloodReportToS3({
        userId: report.userId,
        reportId: report.id,
        filename: file.name || 'blood-report',
        contentType,
        bytes,
    });

    await prisma.bloodReport.update({
        where: { id: reportId },
        data: { fileUrl: storageKey },
    });

    try {
        await saveBloodReportTextExtractFromBytes({
            reportId: report.id,
            bytes,
            contentType,
            filename: file.name || 'blood-report',
        });
    } catch (err) {
        console.error('[AdminBloodUpload] Text extraction failed:', err);
    }

    try {
        const { enqueueAndDispatch } = await import('@/lib/ipd/worker');
        const latestIpd = await prisma.iPD.findFirst({
            where: { userId: report.userId },
            orderBy: { createdAt: 'desc' },
            select: { id: true },
        });
        if (latestIpd) {
            await enqueueAndDispatch({
                userId: report.userId,
                ipdId: latestIpd.id,
                triggeredBy: 'admin',
                provider: 'openai',
            });
        } else {
            await enqueueAndDispatch({ userId: report.userId, triggeredBy: 'auto' });
        }
    } catch (err) {
        console.error('[AdminBloodUpload] IPD regeneration trigger failed:', err);
    }

    try {
        const phone = report.user.phoneNumber || report.user.whatsappNumber;
        if (phone) {
            const { sendWhatsAppTextMessage } = await import('@/lib/whatsapp/sendWhatsapp');
            const { buildPhoneCandidates } = await import('@/lib/whatsapp/phone');
            const { getPresignedDownloadUrl, isStoredS3Key } = await import('@/lib/storage/s3');

            const REPORT_LINK_TTL = 7 * 24 * 3600;
            const downloadUrl = isStoredS3Key(storageKey)
                ? await getPresignedDownloadUrl(storageKey, REPORT_LINK_TTL)
                : storageKey;

            const name = report.user.name?.split(' ')[0] || 'there';
            const waPhone = buildPhoneCandidates(phone)[0];

            await sendWhatsAppTextMessage(
                waPhone,
                `🩸 ${name}, your Thyrocare blood report is ready.\n\n` +
                `📄 Download your report here:\n${downloadUrl}\n\n` +
                `(Link valid for 7 days)\n\n` +
                `Our clinical team is reviewing your results — your personalised supplement plan will be ready within 24 hours. 👨‍⚕️`,
                true,
            );
        }
    } catch (err) {
        console.error('[AdminBloodUpload] WhatsApp notification failed:', err);
    }

    return NextResponse.json({ success: true });
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { uploadBloodReportToS3, validateBloodReportFile } from '@/lib/storage/bloodReportUpload';
import { isS3Configured } from '@/lib/storage/s3';
import { saveBloodReportTextExtractFromBytes } from '@/lib/blood-report/bloodReportContext';
import { enqueueAndDispatch } from '@/lib/ipd/worker';
import { sendBloodWorkUploaded } from '@/lib/whatsapp/journey/phase2Messages';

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
    { params }: { params: Promise<{ id: string }> },
) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: ipdId } = await params;

    if (!isS3Configured()) {
        return NextResponse.json({ error: 'File storage is not configured.' }, { status: 503 });
    }

    const ipd = await prisma.iPD.findUnique({
        where: { id: ipdId },
        select: { id: true, userId: true },
    });
    if (!ipd) {
        return NextResponse.json({ error: 'IPD not found' }, { status: 404 });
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

    const report = await prisma.bloodReport.create({
        data: {
            userId: ipd.userId,
            reportType: 'uploaded',
            status: 'uploaded',
        },
    });

    let storageKey: string;
    try {
        storageKey = await uploadBloodReportToS3({
            userId: ipd.userId,
            reportId: report.id,
            filename: file.name || 'blood-report',
            contentType,
            bytes,
        });
    } catch (uploadErr) {
        await prisma.bloodReport.delete({ where: { id: report.id } }).catch(() => {});
        throw uploadErr;
    }

    await prisma.bloodReport.update({
        where: { id: report.id },
        data: { fileUrl: storageKey },
    });

    await sendBloodWorkUploaded(ipd.userId);

    try {
        await saveBloodReportTextExtractFromBytes({
            reportId: report.id,
            bytes,
            contentType,
            filename: file.name || 'blood-report',
        });
    } catch (err) {
        console.error('[AdminIPDBloodUpload] Text extraction failed (upload still saved):', err);
    }

    try {
        await enqueueAndDispatch({
            userId: ipd.userId,
            ipdId: ipd.id,
            triggeredBy: 'admin',
        });
    } catch (err) {
        console.error('[AdminIPDBloodUpload] IPD regen enqueue failed:', err);
    }

    return NextResponse.json({ success: true, reportId: report.id });
}

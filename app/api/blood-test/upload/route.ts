import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import {
    uploadBloodReportToS3,
    validateBloodReportFile,
} from '@/lib/storage/bloodReportUpload';
import { isS3Configured } from '@/lib/storage/s3';
import { saveBloodReportTextExtractFromBytes } from '@/lib/blood-report/bloodReportContext';
import { enqueueAndDispatch } from '@/lib/ipd/worker';
import { sendBloodWorkUploaded } from '@/lib/whatsapp/journey/phase2Messages';
import { notifyAdminsBloodReportUploaded } from '@/lib/whatsapp/journey/adminMessages';

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        if (!isS3Configured()) {
            return NextResponse.json(
                { error: 'File storage is not configured. Contact support.' },
                { status: 503 },
            );
        }

        const already = await prisma.bloodReport.findFirst({
            where: {
                userId: session.userId,
                OR: [
                    { reportType: 'uploaded' },
                    { reportType: 'thyrocare', status: { not: 'cancelled' } },
                ],
            },
        });
        if (already) {
            return NextResponse.json(
                { error: 'You already have a blood test upload or booking on file.' },
                { status: 409 },
            );
        }

        const formData = await req.formData();
        const fileEntry = formData.get('file');

        if (!fileEntry || typeof fileEntry === 'string') {
            return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
        }

        const file = fileEntry as File;
        const contentType = file.type || 'application/octet-stream';
        const bytes = Buffer.from(await file.arrayBuffer());

        const validationError = validateBloodReportFile({
            contentType,
            size: bytes.length,
        });
        if (validationError) {
            return NextResponse.json({ error: validationError }, { status: 400 });
        }

        const report = await prisma.bloodReport.create({
            data: {
                userId: session.userId,
                reportType: 'uploaded',
                status: 'uploaded',
            },
        });

        let storageKey: string;
        try {
            storageKey = await uploadBloodReportToS3({
                userId: session.userId,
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

        const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { name: true, phoneNumber: true, whatsappNumber: true },
        });
        void notifyAdminsBloodReportUploaded({
            userId: session.userId,
            patientName: user?.name || 'Unknown patient',
            patientPhone: user?.phoneNumber || user?.whatsappNumber || null,
            filename: file.name || 'Blood report',
        });

        await sendBloodWorkUploaded(session.userId);

        try {
            await saveBloodReportTextExtractFromBytes({
                reportId: report.id,
                bytes,
                contentType,
                filename: file.name || 'blood-report',
            });
        } catch (extractErr) {
            console.error('[BloodUpload] Text extraction failed (upload still saved):', extractErr);
        }

        const existingIpd = await prisma.iPD.findFirst({
            where: { userId: session.userId },
            orderBy: { version: 'desc' },
        });
        if (existingIpd) {
            enqueueAndDispatch({
                userId: session.userId,
                ipdId: existingIpd.id,
                triggeredBy: 'admin',
            }).catch((err) => console.error('[BloodUpload] IPD regen enqueue failed:', err));
        }

        return NextResponse.json({
            success: true,
            reportId: report.id,
        });

    } catch (error) {
        console.error('Upload Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

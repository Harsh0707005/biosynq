import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { Prisma } from '@prisma/client';
import { getSession } from '@/lib/session';
import { uploadBloodReportToS3, validateBloodReportFile } from '@/lib/storage/bloodReportUpload';
import { isS3Configured } from '@/lib/storage/s3';
import { saveBloodReportTextExtractFromBytes } from '@/lib/blood-report/bloodReportContext';
import { parseBloodReportToLabs } from '@/lib/blood-report/parseBloodReportToLabs';
import { checkRequiredMarkers } from '@/lib/blood-report/requiredMarkers';
import { sendBloodReportMarkersMissingEmail } from '@/lib/email/bloodReportCheckEmails';
import { getPlanBloodStep } from '@/lib/plan/bloodStep';
import { enqueueAndDispatch } from '@/lib/ipd/worker';
import { sendBloodWorkUploaded } from '@/lib/whatsapp/journey/phase2Messages';
import { notifyAdminsBloodReportUploaded } from '@/lib/whatsapp/journey/adminMessages';

/**
 * Upload the report someone already has, then read it and check it covers the markers the plan
 * needs. Unlike /api/blood-test/upload this replaces a previous attempt rather than refusing
 * it: a report we turned down has to be replaceable, or the person is stuck.
 */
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

        const step = await getPlanBloodStep(session.userId);
        if (!step.paid) {
            return NextResponse.json({ error: 'Complete your payment first.' }, { status: 402 });
        }
        if (step.status === 'scheduled') {
            return NextResponse.json(
                { error: 'You already have a home collection booked.' },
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

        const validationError = validateBloodReportFile({ contentType, size: bytes.length });
        if (validationError) {
            return NextResponse.json({ error: validationError }, { status: 400 });
        }

        // Reuse the row when they are replacing a report we turned down, so one person keeps one
        // uploaded report and the older checks do not pile up.
        const existing = await prisma.bloodReport.findFirst({
            where: { userId: session.userId, reportType: 'uploaded', status: { not: 'cancelled' } },
            orderBy: { createdAt: 'desc' },
            select: { id: true },
        });

        const report = existing
            ? await prisma.bloodReport.update({
                  where: { id: existing.id },
                  data: {
                      status: 'uploaded',
                      fileUrl: null,
                      textualExtract: null,
                      textualExtractAt: null,
                      results: Prisma.DbNull,
                      markerCheck: Prisma.DbNull,
                      isOpened: false,
                  },
              })
            : await prisma.bloodReport.create({
                  data: { userId: session.userId, reportType: 'uploaded', status: 'uploaded' },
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
            if (!existing) {
                await prisma.bloodReport.delete({ where: { id: report.id } }).catch(() => {});
            }
            throw uploadErr;
        }

        await prisma.bloodReport.update({
            where: { id: report.id },
            data: { fileUrl: storageKey },
        });

        // Read the file, then check what was read against the required markers.
        let markers: Array<{ name?: unknown }> | null = null;
        try {
            const text = await saveBloodReportTextExtractFromBytes({
                reportId: report.id,
                bytes,
                contentType,
                filename: file.name || 'blood-report',
            });
            if (text) {
                const user = await prisma.user.findUnique({
                    where: { id: session.userId },
                    select: { gender: true, age: true },
                });
                markers = await parseBloodReportToLabs(text, {
                    reportId: report.id,
                    patientGender: user?.gender ?? null,
                    patientAge: user?.age ?? null,
                });
            }
        } catch (readErr) {
            console.error('[plan/blood-step/upload] could not read report:', readErr);
        }

        const check = checkRequiredMarkers(markers);
        await prisma.bloodReport.update({
            where: { id: report.id },
            data: { markerCheck: check as unknown as Prisma.InputJsonValue },
        });

        if (check.ok) {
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
            await sendBloodWorkUploaded(session.userId).catch((err) =>
                console.error('[plan/blood-step/upload] whatsapp notice failed:', err),
            );

            const ipd = await prisma.iPD.findFirst({
                where: { userId: session.userId },
                orderBy: { version: 'desc' },
                select: { id: true },
            });
            if (ipd) {
                enqueueAndDispatch({
                    userId: session.userId,
                    ipdId: ipd.id,
                    triggeredBy: 'admin',
                }).catch((err) =>
                    console.error('[plan/blood-step/upload] IPD regen enqueue failed:', err),
                );
            }
        } else {
            await sendBloodReportMarkersMissingEmail({
                userId: session.userId,
                missing: check.missing,
                readable: check.markersRead > 0,
            });
        }

        return NextResponse.json({
            success: true,
            reportId: report.id,
            ok: check.ok,
            missing: check.missing,
            markersRead: check.markersRead,
            step: await getPlanBloodStep(session.userId),
        });
    } catch (error) {
        console.error('[plan/blood-step/upload]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

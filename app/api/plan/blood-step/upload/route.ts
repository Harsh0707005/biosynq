import { NextRequest, NextResponse, after } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { uploadBloodReportToS3, validateBloodReportFile } from '@/lib/storage/bloodReportUpload';
import { isS3Configured } from '@/lib/storage/s3';
import { runPlanMarkerCheck } from '@/lib/blood-report/planMarkerCheck';
import { getPlanBloodStep } from '@/lib/plan/bloodStep';

/**
 * Take the report someone already has, then read it and check it covers the markers the plan
 * needs.
 *
 * The response comes back as soon as the file is stored. Reading it takes two LLM passes, far
 * longer than a proxy holds a request open, so that runs after the response and the page polls
 * /api/plan/blood-step for the verdict.
 *
 * Unlike /api/blood-test/upload this replaces a previous attempt rather than refusing it: a
 * report we turned down has to be replaceable, or the person is stuck.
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
        const filename = file.name || 'blood-report';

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
                filename,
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

        after(async () => {
            try {
                await runPlanMarkerCheck({
                    userId: session.userId,
                    reportId: report.id,
                    bytes,
                    contentType,
                    filename,
                });
            } catch (err) {
                console.error('[plan/blood-step/upload] marker check failed:', err);
            }
        });

        return NextResponse.json({
            success: true,
            reportId: report.id,
            checking: true,
            step: await getPlanBloodStep(session.userId),
        });
    } catch (error) {
        console.error('[plan/blood-step/upload]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

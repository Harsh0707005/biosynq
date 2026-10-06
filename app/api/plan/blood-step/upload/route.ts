import { NextRequest, NextResponse, after } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { uploadBloodReportToS3, validateBloodReportFile } from '@/lib/storage/bloodReportUpload';
import { isS3Configured } from '@/lib/storage/s3';
import { runPlanMarkerCheck } from '@/lib/blood-report/planMarkerCheck';
import { isPlanMarkerCheckEnabled } from '@/lib/blood-report/markerCheckFlag';
import { acceptUploadedReport } from '@/lib/blood-report/acceptUploadedReport';
import { getPlanBloodStep } from '@/lib/plan/bloodStep';

/** Enough for several panels from different labs, not enough to be an upload dumping ground. */
const MAX_UPLOADED_REPORTS = 10;

/**
 * Take a report someone already has, then read it and check it covers the markers the plan
 * needs.
 *
 * The response comes back as soon as the file is stored. Reading it takes two LLM passes, far
 * longer than a proxy holds a request open, so that runs after the response and the page polls
 * /api/plan/blood-step for the verdict.
 *
 * People can upload more than one report, and every one of them is used. While the automated
 * marker check is switched off the report is simply accepted and the team follows up if a marker
 * turns out to be missing.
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

        // A person can have several reports (a lipid panel from one lab, thyroid from another), and
        // the plan is built from all of them, so each upload is its own record.
        const existingCount = await prisma.bloodReport.count({
            where: { userId: session.userId, reportType: 'uploaded', status: { not: 'cancelled' } },
        });
        if (existingCount >= MAX_UPLOADED_REPORTS) {
            return NextResponse.json(
                { error: `You can upload up to ${MAX_UPLOADED_REPORTS} reports. Please contact us if you need to add more.` },
                { status: 400 },
            );
        }

        const checkEnabled = isPlanMarkerCheckEnabled();
        const report = await prisma.bloodReport.create({
            data: {
                userId: session.userId,
                reportType: 'uploaded',
                status: 'uploaded',
                notes: `Uploaded file: ${filename}`,
            },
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
            await prisma.bloodReport.delete({ where: { id: report.id } }).catch(() => {});
            throw uploadErr;
        }

        await prisma.bloodReport.update({
            where: { id: report.id },
            data: { fileUrl: storageKey },
        });

        if (checkEnabled) {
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
        } else {
            // No automated verdict: tell the team and the person, and fold the report into the plan.
            after(async () => {
                try {
                    await acceptUploadedReport({ userId: session.userId, filename });
                } catch (err) {
                    console.error('[plan/blood-step/upload] accept failed:', err);
                }
            });
        }

        return NextResponse.json({
            success: true,
            reportId: report.id,
            checking: checkEnabled,
            step: await getPlanBloodStep(session.userId),
        });
    } catch (error) {
        console.error('[plan/blood-step/upload]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

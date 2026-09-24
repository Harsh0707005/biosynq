import { NextResponse, after } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { runPlanMarkerCheck } from '@/lib/blood-report/planMarkerCheck';
import { getPlanBloodStep } from '@/lib/plan/bloodStep';

/**
 * Read a stored report again.
 *
 * A read that was cut short — a restart, a deploy, an LLM call that never came back — leaves
 * the file uploaded and unjudged. Rather than making the person upload the same report twice,
 * this picks it up from storage, reusing the transcription if that part already finished.
 */
export async function POST() {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const report = await prisma.bloodReport.findFirst({
            where: { userId: session.userId, reportType: 'uploaded', status: { not: 'cancelled' } },
            orderBy: { createdAt: 'desc' },
            select: { id: true, fileUrl: true, markerCheck: true },
        });

        if (!report?.fileUrl) {
            return NextResponse.json(
                { error: 'There is no uploaded report to check.' },
                { status: 404 },
            );
        }

        // Already judged: hand back what we have rather than paying for the read twice.
        if (report.markerCheck) {
            return NextResponse.json({
                success: true,
                checking: false,
                step: await getPlanBloodStep(session.userId),
            });
        }

        // Touch the row so the wait clock restarts and the page shows this as in progress.
        await prisma.bloodReport.update({
            where: { id: report.id },
            data: { status: 'uploaded' },
        });

        after(async () => {
            try {
                await runPlanMarkerCheck({ userId: session.userId, reportId: report.id });
            } catch (err) {
                console.error('[plan/blood-step/recheck] marker check failed:', err);
            }
        });

        return NextResponse.json({
            success: true,
            checking: true,
            step: await getPlanBloodStep(session.userId),
        });
    } catch (error) {
        console.error('[plan/blood-step/recheck]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

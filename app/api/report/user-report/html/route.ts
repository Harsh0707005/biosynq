import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { generateAndStoreUserReport } from '@/lib/ipd/generateAndStoreUserReport';

// Allow up to 2 minutes — generation calls OpenAI and can take ~60s
export const maxDuration = 120;

const RELEASED_STATES = ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW', 'PAUSED'];

export async function GET(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const userId = session.userId;
        // When noGenerate=true, only return stored report — never trigger generation.
        // Used by the fast-path check so a timeout never spawns a concurrent generation.
        const noGenerate = req.nextUrl.searchParams.get('noGenerate') === 'true';

        const report = await prisma.healthReport.findFirst({
            where: { userId },
            orderBy: { createdAt: 'desc' },
            select: { nutrientPlan: true },
        });

        const np = report?.nutrientPlan as Record<string, any> | null;
        let htmlContent = np?.userReport?.htmlContent as string | undefined;
        const templateVersion = np?.userReport?.templateVersion as number | undefined;

        // Stale v1 report (OpenAI-generated HTML, not template-rendered) — treat as missing
        if (htmlContent && (templateVersion ?? 1) < 3) {
            htmlContent = undefined;
        }

        if (!htmlContent) {
            if (noGenerate) {
                return NextResponse.json({ error: 'Report not yet available' }, { status: 404 });
            }

            const hasReleasedIpd = await prisma.iPD.findFirst({
                where: { userId, state: { in: RELEASED_STATES } },
                select: { id: true },
            });

            if (!hasReleasedIpd) {
                return NextResponse.json({ error: 'Report not yet available' }, { status: 404 });
            }

            const result = await generateAndStoreUserReport(userId);
            if (!result.ok) {
                return NextResponse.json({ error: result.reason ?? 'Could not generate report' }, { status: 500 });
            }

            const updated = await prisma.healthReport.findFirst({
                where: { userId },
                orderBy: { createdAt: 'desc' },
                select: { nutrientPlan: true },
            });
            const np2 = updated?.nutrientPlan as Record<string, any> | null;
            htmlContent = np2?.userReport?.htmlContent as string | undefined;
        }

        if (!htmlContent) {
            return NextResponse.json({ error: 'Report generation failed' }, { status: 500 });
        }

        return NextResponse.json({ htmlContent });
    } catch (error) {
        console.error('Error fetching user report HTML:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

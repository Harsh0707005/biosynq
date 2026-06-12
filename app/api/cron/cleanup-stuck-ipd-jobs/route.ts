import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';

const STUCK_THRESHOLD_MINUTES = 30;

// Vercel cron secret — set CRON_SECRET env var to protect this endpoint.
function isAuthorized(req: NextRequest): boolean {
    const authHeader = req.headers.get('authorization');
    const secret = process.env.CRON_SECRET;
    if (!secret) return true; // no secret configured → allow (dev)
    return authHeader === `Bearer ${secret}`;
}

export async function GET(req: NextRequest) {
    if (!isAuthorized(req)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const cutoff = new Date(Date.now() - STUCK_THRESHOLD_MINUTES * 60 * 1000);

    const { count } = await prisma.iPDGenerationJob.updateMany({
        where: {
            status: { in: ['PENDING', 'PROCESSING'] },
            startedAt: { lt: cutoff },
        },
        data: {
            status: 'FAILED',
            completedAt: new Date(),
            error: `Auto-cancelled: job was stuck in processing state for over ${STUCK_THRESHOLD_MINUTES} minutes`,
        },
    });

    console.log(`[CronCleanup] Marked ${count} stuck IPD job(s) as FAILED (threshold: ${STUCK_THRESHOLD_MINUTES}min)`);

    return NextResponse.json({
        cleaned: count,
        cutoff: cutoff.toISOString(),
        thresholdMinutes: STUCK_THRESHOLD_MINUTES,
    });
}

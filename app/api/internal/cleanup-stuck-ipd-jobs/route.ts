import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';

const STUCK_THRESHOLD_MINUTES = 30;

// Internal API only — called from system cron via localhost.
// Should not be exposed publicly (firewall / reverse proxy should block external access to /api/internal/*).
export async function POST(_req: NextRequest) {
    const cutoff = new Date(Date.now() - STUCK_THRESHOLD_MINUTES * 60 * 1000);

    const { count } = await prisma.iPDGenerationJob.updateMany({
        where: {
            status: { in: ['PENDING', 'PROCESSING'] },
            startedAt: { lt: cutoff },
        },
        data: {
            status: 'FAILED',
            completedAt: new Date(),
            error: `Auto-cancelled: stuck in processing for over ${STUCK_THRESHOLD_MINUTES} minutes`,
        },
    });

    console.log(`[CleanupStuckJobs] Marked ${count} stuck IPD job(s) as FAILED`);

    return NextResponse.json({ cleaned: count, cutoff: cutoff.toISOString() });
}

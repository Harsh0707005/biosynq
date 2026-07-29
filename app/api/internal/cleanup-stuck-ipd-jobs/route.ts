import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { IPD_GENERATION_TIMEOUT_MINUTES } from '@/lib/ipd/generationJobConfig';

// Internal API only — called from system cron via localhost.
// Should not be exposed publicly (firewall / reverse proxy should block external access to /api/internal/*).
export async function POST(_req: NextRequest) {
    const cutoff = new Date(Date.now() - IPD_GENERATION_TIMEOUT_MINUTES * 60 * 1000);

    const { count } = await prisma.iPDGenerationJob.updateMany({
        where: {
            status: { in: ['PENDING', 'PROCESSING'] },
            startedAt: { lt: cutoff },
        },
        data: {
            status: 'FAILED',
            completedAt: new Date(),
            error: `Generation timed out after ${IPD_GENERATION_TIMEOUT_MINUTES} minutes and was cancelled`,
        },
    });

    console.log(`[CleanupStuckJobs] Marked ${count} timed-out IPD job(s) as FAILED`);

    return NextResponse.json({ cleaned: count, cutoff: cutoff.toISOString() });
}

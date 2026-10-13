import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { submitRecalibration } from '@/lib/recalibration/service';

/**
 * Finishes the questionnaire. The answers are validated again here, saved as final, and the plan job
 * for the next month is queued from this one call, so closing the tab afterwards cannot lose it.
 */
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const body = await req.json().catch(() => ({}));
        const result = await submitRecalibration(session.userId, body?.answers);
        if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
        return NextResponse.json({
            success: true,
            cycleNumber: result.cycleNumber,
            planQueued: result.planQueued,
            retest: result.flags.some((f) => f.code === 'biotin_pause'),
        });
    } catch (error) {
        console.error('Recalibration submit error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

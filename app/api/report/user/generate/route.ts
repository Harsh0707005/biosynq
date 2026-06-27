import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { generateAndStoreUserReport } from '@/lib/ipd/generateAndStoreUserReport';

/**
 * POST /api/report/user/generate
 *
 * Generates the 14-section patient-friendly User Report from the latest ADMIN_APPROVED IPD.
 * No separate user_report_released flag required — ADMIN_APPROVED state is the gate.
 */
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const result = await generateAndStoreUserReport(session.userId);

        if (!result.ok) {
            const status = result.reason?.includes('No ADMIN_APPROVED') ? 400
                : result.reason?.includes('Escalation') ? 403
                : 500;
            return NextResponse.json({ error: result.reason ?? 'User report generation failed' }, { status });
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Error generating User Report:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { getPlanBloodStep } from '@/lib/plan/bloodStep';

/** Where the person stands in the blood-work step: drives the thank-you page and the Part 2 gate. */
export async function GET() {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        return NextResponse.json(await getPlanBloodStep(session.userId));
    } catch (error) {
        console.error('[plan/blood-step]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { getRecalibrationForUser, saveRecalibrationAnswers } from '@/lib/recalibration/service';

/** The questionnaire for the month ahead: whether it is open, what it adapts to, and any saved answers. */
export async function GET() {
    try {
        const session = await getSession();
        if (!session?.userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const { state, context, answers } = await getRecalibrationForUser(session.userId);
        return NextResponse.json({ state, context, answers });
    } catch (error) {
        console.error('Recalibration GET error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

/** Saves progress as the person goes, so closing the tab loses nothing. */
export async function PUT(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const body = await req.json().catch(() => ({}));
        const result = await saveRecalibrationAnswers(session.userId, body?.answers);
        if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Recalibration PUT error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

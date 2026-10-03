import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { getPlanBloodStep } from '@/lib/plan/bloodStep';

/** A plan a doctor has released is one the person can actually open on their dashboard. */
const RELEASED_IPD_STATES = ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW'];

/** Where the person stands in the blood-work step: drives the thank-you page and the Part 2 gate. */
export async function GET() {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // The page also has to say what comes after the blood work: the rest of the
        // questionnaire, then the wait while the clinical team reads everything.
        const [step, user, released] = await Promise.all([
            getPlanBloodStep(session.userId),
            prisma.user.findUnique({
                where: { id: session.userId },
                select: { hasCompletedQuizPart2: true, hasCompletedQuiz: true },
            }),
            prisma.iPD.findFirst({
                where: { userId: session.userId, state: { in: RELEASED_IPD_STATES } },
                select: { id: true },
            }),
        ]);

        return NextResponse.json({
            ...step,
            questionnaireComplete: Boolean(user?.hasCompletedQuizPart2 || user?.hasCompletedQuiz),
            planReleased: Boolean(released),
        });
    } catch (error) {
        console.error('[plan/blood-step]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

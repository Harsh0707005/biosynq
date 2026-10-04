import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { finalizeQuestionnaireForUser } from '@/lib/quiz/finalizeQuestionnaire';

/**
 * Marks Part 1 or Part 2 of the questionnaire complete.
 *
 * Part 1 only sets its flag — half a questionnaire is not something to build a plan from.
 * Part 2 means both halves are in, so the server scores them and queues the plan here rather
 * than leaving that to a chain of calls the browser has to finish.
 */
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json().catch(() => ({}));
        const part = body?.part;

        if (part !== 1 && part !== 2) {
            return NextResponse.json({ error: 'part must be 1 or 2' }, { status: 400 });
        }

        if (part === 1) {
            await prisma.user.update({
                where: { id: session.userId },
                data: { hasCompletedQuizPart1: true },
            });
            return NextResponse.json({ success: true, part: 1 });
        }

        await prisma.user.update({
            where: { id: session.userId },
            data: {
                hasCompletedQuizPart2: true,
                hasCompletedQuiz: true,
            },
        });

        // The flags above are what gates the rest of the app, so they are saved whatever happens
        // to the plan: a finalize that fails leaves someone with a complete questionnaire and a
        // plan an admin can regenerate, not a questionnaire they are asked to fill again.
        let result;
        try {
            result = await finalizeQuestionnaireForUser(session.userId);
        } catch (error) {
            console.error('[quiz/complete-part] finalize failed:', error);
            return NextResponse.json({ success: true, part: 2, planQueued: false });
        }

        return NextResponse.json({
            success: true,
            part: 2,
            planQueued: result.finalized ? result.jobQueued : false,
            ...(result.finalized ? {} : { finalizeSkipped: result.reason }),
        });
    } catch (error) {
        console.error('Error completing quiz part:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

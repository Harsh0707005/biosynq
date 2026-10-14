import { after, NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { finalizeQuestionnaireForUser } from '@/lib/quiz/finalizeQuestionnaire';
import { sendQuestionnairePart2Invite } from '@/lib/whatsapp/journey/questionnairePart2Invite';

/**
 * Marks a half of the questionnaire complete and builds the plan that half allows.
 *
 * The first half gets a preliminary plan the clinical team can already read; the second
 * regenerates it from the fuller answers. Both happen here rather than in a chain of calls the
 * browser has to finish, because a closed tab used to mean no plan at all.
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

        await prisma.user.update({
            where: { id: session.userId },
            data:
                part === 1
                    ? { hasCompletedQuizPart1: true }
                    : { hasCompletedQuizPart2: true, hasCompletedQuiz: true },
        });

        // First half done: invite them, on WhatsApp, to finish the rest. After the response, so a slow
        // send never holds up the report they are waiting for.
        if (part === 1) {
            const userId = session.userId;
            after(() => sendQuestionnairePart2Invite(userId));
        }

        // The flags above are what gates the rest of the app, so they are saved whatever happens
        // to the plan: a finalize that fails leaves someone with their progress intact and a plan
        // an admin can regenerate, not a questionnaire they are asked to fill again.
        let result;
        try {
            result = await finalizeQuestionnaireForUser(session.userId);
        } catch (error) {
            console.error('[quiz/complete-part] finalize failed:', error);
            return NextResponse.json({ success: true, part, planQueued: false });
        }

        return NextResponse.json({
            success: true,
            part,
            planQueued: result.finalized ? result.jobQueued : false,
            ...(result.finalized
                ? { planStage: result.stage, planRegenerated: result.regenerated }
                : { finalizeSkipped: result.reason }),
        });
    } catch (error) {
        console.error('Error completing quiz part:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

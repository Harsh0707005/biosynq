import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

/**
 * Marks Part 1 or Part 2 questionnaire complete on the user.
 * Part 1 does not set hasCompletedQuiz (full funnel) — only the part flag.
 * Part 2 sets both hasCompletedQuizPart2 and hasCompletedQuiz.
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
        return NextResponse.json({ success: true, part: 2 });
    } catch (error) {
        console.error('Error completing quiz part:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

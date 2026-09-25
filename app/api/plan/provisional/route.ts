import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { normalizeWaistInResponses } from '@/lib/quiz/measurements';
import { buildProvisionalReport } from '@/lib/plan/provisionalScores';

export async function GET() {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const [quizResponses, user] = await Promise.all([
            prisma.quizResponse.findMany({
                where: { userId: session.userId },
                select: { questionId: true, answer: true },
            }),
            prisma.user.findUnique({
                where: { id: session.userId },
                select: { name: true, gender: true },
            }),
        ]);

        const formatted: Record<string, unknown> = {};
        for (const row of quizResponses) {
            formatted[row.questionId] = row.answer;
        }
        const normalized = normalizeWaistInResponses(formatted);

        if (!normalized.gender && user?.gender) {
            normalized.gender = user.gender;
        }

        const report = buildProvisionalReport(normalized);
        const firstName = (user?.name || '').trim().split(/\s+/)[0] || 'there';

        return NextResponse.json({
            firstName,
            ...report,
        });
    } catch (error) {
        console.error('[plan/provisional]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma/db';
import { ADMIN_SESSION_COOKIE, isAdminAuthed } from '@/lib/admin/isAdminAuthed';
import { getQuestionnaireConfig } from '@/lib/settings/questionnaireConfig';
import { enrichQuestionnaireSnapshot } from '@/lib/quiz/questionnaireProfile';
import { QUIZ_PROGRESS_QUESTION_ID } from '@/lib/quiz/stuckQuestionnairePage';

/** Progress bookkeeping rows the quiz writes alongside real answers. */
const PROGRESS_QUESTION_IDS = new Set([
    QUIZ_PROGRESS_QUESTION_ID,
    '__lifestyle_progress_part2__',
]);

/**
 * Everything a person has answered, whether or not it ever became an IPD.
 *
 * The split questionnaire only produces an assessment (and therefore an IPD) when Part 2 is
 * submitted, so someone who paid and stopped after their blood work had no record an admin could
 * open — their answers were in the database and nowhere on screen. This reads them directly.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
    try {
        const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
        if (!isAdminAuthed(token)) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { id } = await ctx.params;

        const [user, screens] = await Promise.all([
            prisma.user.findUnique({
                where: { id },
                select: {
                    id: true,
                    name: true,
                    phoneNumber: true,
                    email: true,
                    age: true,
                    gender: true,
                    hasCompletedQuizPart1: true,
                    hasCompletedQuizPart2: true,
                    hasCompletedQuiz: true,
                    quizResponses: {
                        where: { section: 'lifestyle' },
                        orderBy: { createdAt: 'asc' },
                        select: { questionId: true, answer: true, createdAt: true },
                    },
                    questionnaireResponse: { select: { responses: true, completedAt: true } },
                    _count: { select: { ipds: true } },
                },
            }),
            getQuestionnaireConfig(),
        ]);

        if (!user) return NextResponse.json({ error: 'Not found' }, { status: 404 });

        const answers = new Map<string, unknown>();
        let firstSavedAt: Date | null = null;
        let lastSavedAt: Date | null = null;
        for (const row of user.quizResponses) {
            if (PROGRESS_QUESTION_IDS.has(row.questionId)) continue;
            answers.set(row.questionId, row.answer);
            if (!firstSavedAt) firstSavedAt = row.createdAt;
            lastSavedAt = row.createdAt;
        }

        // Walk the live questionnaire so answers read in the order the person saw them, and so a
        // question they skipped shows as skipped rather than silently vanishing.
        const seen = new Set<string>();
        const sections = screens
            .map((screen) => {
                const questions = screen.questions
                    .filter((q) => answers.has(q.id))
                    .map((q) => {
                        seen.add(q.id);
                        return {
                            id: q.id,
                            part: (q.part ?? 1) as 1 | 2,
                            question: q.question,
                            answer: answers.get(q.id) ?? null,
                        };
                    });
                return { id: screen.id, title: screen.title, questions };
            })
            .filter((s) => s.questions.length > 0);

        // Answers with no question left in the config: an older wording, or the few fields /start
        // collects before the questionnaire proper.
        const extras = [...answers.entries()]
            .filter(([key]) => !seen.has(key))
            .map(([key, value]) => ({ id: key, part: null, question: key, answer: value }));

        return NextResponse.json({
            user: {
                id: user.id,
                name: user.name,
                phoneNumber: user.phoneNumber,
                email: user.email,
                age: user.age,
                gender: user.gender,
                hasCompletedQuizPart1: user.hasCompletedQuizPart1,
                hasCompletedQuizPart2: user.hasCompletedQuizPart2,
                hasCompletedQuiz: user.hasCompletedQuiz,
                ipdCount: user._count.ipds,
            },
            answered: answers.size,
            part1Answered: sections.reduce(
                (n, s) => n + s.questions.filter((q) => q.part === 1).length,
                0,
            ),
            part2Answered: sections.reduce(
                (n, s) => n + s.questions.filter((q) => q.part === 2).length,
                0,
            ),
            firstSavedAt,
            lastSavedAt,
            sections,
            extras,
            // The same shape the IPD prompt is built from, so an admin can see what the plan
            // would be generated against.
            snapshot: enrichQuestionnaireSnapshot(Object.fromEntries(answers), {
                questionnaireResponse: user.questionnaireResponse?.responses,
            }),
            startAnswers: user.questionnaireResponse?.responses ?? null,
        });
    } catch (error) {
        console.error('[admin/users/questionnaire]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

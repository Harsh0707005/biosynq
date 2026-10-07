import { prisma } from '@/lib/prisma/db';
import { inapplicableQuestionIds } from '@/lib/quiz/questionAudience';

/**
 * Deletes a person's saved answers to questions meant for the other gender.
 *
 * Changing gender on the details form, or answering the gender question differently on a second
 * attempt, leaves the earlier gender's answers in the database. They would otherwise sit there to
 * be shown again, scored, or sent to the clinical team.
 */
export async function purgeInapplicableAnswers(userId: string, gender: unknown): Promise<number> {
    const ids = inapplicableQuestionIds(gender);
    if (ids.length === 0) return 0;
    const result = await prisma.quizResponse.deleteMany({
        where: { userId, questionId: { in: ids } },
    });
    return result.count;
}

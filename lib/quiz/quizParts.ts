import { QUIZ_SCREENS } from '@/lib/data/quizQuestions';
import type { QuizScreen } from '@/lib/types/quiz';

/** After Part 1 submit, send users here (marketing/plan page built separately). */
export const PART1_COMPLETE_PATH = '/plan';

/**
 * Screens containing only questions for the given questionnaire part.
 * Empty screens (all questions filtered out) are dropped.
 */
export function getQuizScreensForPart(
    part: 1 | 2,
    screens: QuizScreen[] = QUIZ_SCREENS,
): QuizScreen[] {
    return screens
        .map((screen) => ({
            ...screen,
            questions: screen.questions.filter((q) => (q.part ?? 1) === part),
        }))
        .filter((screen) => screen.questions.length > 0);
}

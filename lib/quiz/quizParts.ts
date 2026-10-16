import { QUIZ_SCREENS } from '@/lib/data/quizQuestions';
import type { QuizScreen } from '@/lib/types/quiz';

/** After Part 1 submit, send users here (marketing/plan page built separately). */
export const PART1_COMPLETE_PATH = '/plan';

/**
 * The package order page: blood work, report uploads, Part 2 and status all live here, and people come
 * back to it from emails, WhatsApp and the dashboard. It is deliberately NOT the payment-success URL:
 * Meta's old rule counted a Purchase for every visit to a URL containing "thank-you-spb".
 */
export const PLAN_THANK_YOU_PATH = '/plan/order';

/**
 * Shown once, straight after a payment succeeds, then never again: it is where the browser's Purchase
 * event fires. Anyone without a freshly paid order who opens it is sent on to the order page.
 */
export const PLAN_PAYMENT_SUCCESS_PATH = '/plan/thank-you-spb';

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

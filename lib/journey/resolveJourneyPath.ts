/**
 * Where "Continue my journey" should take someone, in one place.
 *
 * The landing page, the login modal and /start each carried their own copy of this decision, and
 * only some knew about the package flow: the landing page sent a package buyer who had already
 * scheduled their blood work to the old funnel's thank-you page. One resolver means a change to the
 * journey is a change here.
 */
import { PLAN_THANK_YOU_PATH, PART1_COMPLETE_PATH } from '@/lib/quiz/quizParts';

export type JourneyDashboard = {
    allowsDashboard?: boolean;
    quizSubmitted?: boolean;
    hasPrimaryReport?: boolean;
    quizResponses?: Record<string, unknown>;
    bloodLab?: { locked?: boolean } | null;
    bloodTest?: { isCompleted?: boolean } | null;
    bloodStep?: { paid?: boolean } | null;
    hasCompletedQuizPart1?: boolean;
    hasCompletedQuizPart2?: boolean;
};

export type JourneyTarget = { path: string; label: string };

export function resolveJourneyPath(dash: JourneyDashboard | null | undefined): JourneyTarget {
    if (!dash) return { path: '/start', label: 'Build your personalized Supplement kit' };

    if (dash.allowsDashboard) return { path: '/dashboard', label: 'Go to Dashboard' };

    // Package flow. Paid means the blood-work page and everything after it live on the thank-you
    // page: booking, upload, the second half of the questionnaire, then the wait for a plan.
    if (dash.bloodStep?.paid) {
        return { path: PLAN_THANK_YOU_PATH, label: 'Continue Journey' };
    }

    const responses = dash.quizResponses ?? {};
    const hasAnswers = Object.keys(responses).length > 0;
    const marker = responses.__lifestyle_progress__ as { completed?: boolean; part?: number } | undefined;
    const firstHalfDone = Boolean(dash.hasCompletedQuizPart1) || (marker?.completed === true && marker?.part === 1);

    // First half answered, not yet paid: the package page is the next step, not the old funnel.
    if (firstHalfDone && !dash.hasCompletedQuizPart2 && !dash.quizSubmitted) {
        return { path: PART1_COMPLETE_PATH, label: 'Continue Journey' };
    }

    const completed = Boolean(marker?.completed) || Boolean(dash.hasPrimaryReport) || Boolean(dash.quizSubmitted);
    if (hasAnswers && !completed) return { path: '/quiz', label: 'Resume Questionnaire' };

    if (completed) {
        const bloodWorkDone = Boolean(dash.bloodLab?.locked) || Boolean(dash.bloodTest?.isCompleted);
        return { path: bloodWorkDone ? '/funnel/48h' : '/funnel/blood-report', label: 'Continue Journey' };
    }

    return { path: '/start', label: 'Build your personalized Supplement kit' };
}

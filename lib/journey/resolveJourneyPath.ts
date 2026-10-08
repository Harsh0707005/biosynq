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
    const firstHalfDone =
        Boolean(dash.hasCompletedQuizPart1) ||
        Boolean(dash.hasCompletedQuizPart2) ||
        marker?.completed === true;

    // The first half is answered and nothing is paid: the package page is next. This must not
    // look at whether a report exists: the first half itself now produces a preliminary report,
    // and treating that as "finished" sent people who had just answered it to the old funnel.
    if (firstHalfDone) return { path: PART1_COMPLETE_PATH, label: 'Continue Journey' };

    if (hasAnswers) return { path: '/quiz', label: 'Resume Questionnaire' };

    return { path: '/start', label: 'Build your personalized Supplement kit' };
}

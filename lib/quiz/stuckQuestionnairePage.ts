import type { QuizScreen } from '@/lib/types/quiz';

export const QUIZ_PROGRESS_QUESTION_ID = '__lifestyle_progress__';

export type StuckQuestionnairePage = {
    /** Screen title the user is currently on / left off at */
    title: string;
    /** 0–100, matching the in-quiz progress bar formula */
    percent: number;
    /** False when the user has never saved a progress checkpoint */
    started: boolean;
};

function parseScreenIndex(progress: unknown): number | null {
    if (typeof progress === 'number' && Number.isFinite(progress)) {
        return Math.max(0, Math.floor(progress));
    }
    if (progress && typeof progress === 'object') {
        const screenIndex = (progress as { screenIndex?: unknown }).screenIndex;
        if (typeof screenIndex === 'number' && Number.isFinite(screenIndex)) {
            return Math.max(0, Math.floor(screenIndex));
        }
    }
    return null;
}

function isProgressCompleted(progress: unknown): boolean {
    return Boolean(
        progress &&
            typeof progress === 'object' &&
            (progress as { completed?: unknown }).completed === true,
    );
}

/**
 * Derive the questionnaire page a user abandoned, from their saved
 * `__lifestyle_progress__` checkpoint and the current screen list.
 *
 * Returns null when the quiz is finished (or progress marks completed).
 *
 * @param hasAnyQuizAnswers — true if the user has saved any lifestyle answers
 *   (even without a progress checkpoint). Used to treat "answered page 1 but
 *   never hit Next" as stuck on the first screen rather than "Not started".
 */
export function deriveStuckQuestionnairePage(
    hasCompletedQuiz: boolean,
    progressAnswer: unknown,
    screens: QuizScreen[],
    hasAnyQuizAnswers = false,
): StuckQuestionnairePage | null {
    if (hasCompletedQuiz || isProgressCompleted(progressAnswer)) return null;
    if (!screens.length) return null;

    const rawIndex = parseScreenIndex(progressAnswer);
    const hasCheckpoint = rawIndex !== null;
    const started = hasCheckpoint || hasAnyQuizAnswers;
    const screenIndex = hasCheckpoint
        ? Math.min(rawIndex, screens.length - 1)
        : 0;

    const title = screens[screenIndex]?.title?.trim() || screens[0].title;
    const percent = Math.round(((screenIndex + 1) / screens.length) * 100);

    return {
        title: started ? title : 'Not started',
        // Never-started users show 0% so admins don't confuse them with "on page 1".
        percent: started ? percent : 0,
        started,
    };
}

/** Compact label for tables / exports, e.g. "Energy Assessment · 21%" */
export function formatStuckQuestionnairePage(
    stuck: StuckQuestionnairePage | null | undefined,
): string | null {
    if (!stuck) return null;
    if (!stuck.started) return stuck.title;
    return `${stuck.title} · ${stuck.percent}%`;
}

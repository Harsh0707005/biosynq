import { quizMilestonePath } from '@/lib/quiz/progressMilestones';

declare global {
    interface Window {
        fbq?: (...args: unknown[]) => void;
    }
}

const FIRED_STORAGE_KEY = 'quiz_meta_milestones_fired';

function getFiredMilestones(): number[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = sessionStorage.getItem(FIRED_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.filter((n) => typeof n === 'number') : [];
    } catch {
        return [];
    }
}

function markMilestoneFired(milestone: number) {
    const fired = getFiredMilestones();
    if (fired.includes(milestone)) return;
    sessionStorage.setItem(FIRED_STORAGE_KEY, JSON.stringify([...fired, milestone]));
}

export function trackQuizMilestone(milestone: number) {
    if (typeof window === 'undefined' || milestone < 10) return;

    const eventSourceUrl = `${window.location.origin}${quizMilestonePath(milestone)}`;

    const customEventId = crypto.randomUUID();
    window.fbq?.('trackCustom', 'QuizAssessmentProgress', {
        percent_completed: milestone,
    });
    void fetch('/api/meta/capi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            eventName: 'QuizAssessmentProgress',
            eventId: customEventId,
            eventSourceUrl,
        }),
    });

    const pageViewEventId = crypto.randomUUID();
    window.fbq?.('track', 'PageView', {}, { eventID: pageViewEventId });
    void fetch('/api/meta/capi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            eventName: 'PageView',
            eventId: pageViewEventId,
            eventSourceUrl,
        }),
    });
}

/** Update URL slug and fire Meta events once per milestone per session. */
export function syncQuizMilestoneTracking(milestone: number) {
    if (typeof window === 'undefined') return;

    const path = quizMilestonePath(milestone);
    if (window.location.pathname !== path) {
        window.history.replaceState(null, '', path);
    }

    if (milestone < 10) return;

    const fired = getFiredMilestones();
    if (fired.includes(milestone)) return;

    markMilestoneFired(milestone);
    trackQuizMilestone(milestone);
}

export function shouldShowMilestoneNudge(milestone: number): boolean {
    if (milestone !== 50) return false;
    if (typeof window === 'undefined') return false;
    return !sessionStorage.getItem('quiz_nudge_50_shown');
}

export function markMilestoneNudgeShown(milestone: number) {
    if (milestone === 50) {
        sessionStorage.setItem('quiz_nudge_50_shown', '1');
    }
}

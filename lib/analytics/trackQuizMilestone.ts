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

    // A PageView fired from the payment-success URL would be counted as another Purchase by Meta's old
    // URL rule, so none is sent from there.
    if (window.location.pathname === '/plan/thank-you-spb') return;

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
export function syncQuizMilestoneTracking(milestone: number, options: { updateUrl?: boolean } = {}) {
    if (typeof window === 'undefined') return;

    const path = quizMilestonePath(milestone);
    // Embedded in another page, the address bar belongs to that page.
    if (options.updateUrl !== false && window.location.pathname !== path) {
        // Keep the query: `?part=2` is what tells the quiz which half it is showing, and dropping
        // it turned the second half into the first the moment a milestone was crossed.
        window.history.replaceState(window.history.state, '', `${path}${window.location.search}`);
    }

    if (milestone < 10) return;

    const fired = getFiredMilestones();
    if (fired.includes(milestone)) return;

    markMilestoneFired(milestone);
    trackQuizMilestone(milestone);
}

/**
 * The halfway moment, once per session.
 *
 * Keyed separately from the old toast: anyone who saw that earlier in the same session had the
 * old key set, and would never have seen what replaced it.
 */
const HALFWAY_SHOWN_KEY = 'quiz_halfway_shown_v2';

export function shouldShowMilestoneNudge(milestone: number): boolean {
    // Past halfway counts, not just landing exactly on it: a question that is skipped by a
    // condition can step progress straight from 46% to 54% and miss the crossing entirely.
    if (milestone < 50 || milestone >= 100) return false;
    if (typeof window === 'undefined') return false;
    try {
        return !sessionStorage.getItem(HALFWAY_SHOWN_KEY);
    } catch {
        // Private browsing can refuse storage; showing it again is better than never showing it.
        return true;
    }
}

export function markMilestoneNudgeShown(milestone: number) {
    if (milestone < 50) return;
    try {
        sessionStorage.setItem(HALFWAY_SHOWN_KEY, '1');
    } catch {
        // Nothing to do: the screen has been shown, it just will not be remembered.
    }
}

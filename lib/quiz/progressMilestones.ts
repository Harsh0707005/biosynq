export const MILESTONE_NUDGE_PERCENT = 50;

/** Bucket progress into 0, 10, 20, … 100 for URL slugs and Meta tracking. */
export function getQuizProgressMilestone(progressPercent: number): number {
    if (progressPercent >= 100) return 100;
    const bucket = Math.floor(progressPercent / 10) * 10;
    return bucket >= 10 ? bucket : 0;
}

export function quizMilestonePath(milestone: number): string {
    if (milestone < 10) return '/quiz/profile';
    if (milestone === 50) return '/quiz/body-symptoms';
    if (milestone === 80) return '/quiz/lifestyle-health';
    return `/quiz/assessment-${milestone}`;
}

/** Screen index that corresponds to reaching a given milestone bucket. */
export function screenIndexForMilestone(milestone: number, totalScreens: number): number {
    if (totalScreens <= 0) return 0;
    if (milestone >= 100) return totalScreens - 1;
    if (milestone < 10) return 0;
    const idx = Math.ceil((milestone / 100) * totalScreens) - 1;
    return Math.min(totalScreens - 1, Math.max(0, idx));
}

export function parseQuizMilestonePercent(value: string | undefined): number | null {
    if (!value) return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 10 || n > 100 || n % 10 !== 0) return null;
    return n;
}

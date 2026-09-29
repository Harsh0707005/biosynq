import { KIT_MONTH_DAYS } from '@/lib/stack-generation/stackDuration';
import { getIstClock } from '@/lib/time/ist';

/** Whole IST calendar days from `start` through `now` (0 = same IST day). */
export function istCalendarDaysSince(start: Date, now: Date = new Date()): number | null {
    const startKey = getIstClock(start).dateKey;
    const todayKey = getIstClock(now).dateKey;
    const startMs = Date.parse(`${startKey}T12:00:00+05:30`);
    const todayMs = Date.parse(`${todayKey}T12:00:00+05:30`);
    if (!Number.isFinite(startMs) || !Number.isFinite(todayMs)) return null;
    return Math.floor((todayMs - startMs) / (24 * 60 * 60 * 1000));
}

/**
 * True once the first 30-day tracker cycle is over.
 * Cycle days 1–30 still receive reminders. Users who never started Day 1 have not ended Month 1.
 */
export function month1TrackerHasEnded(
    day1StartDate: Date | string | null | undefined,
    now: Date = new Date(),
): boolean {
    if (!day1StartDate) return false;
    const start = day1StartDate instanceof Date ? day1StartDate : new Date(day1StartDate);
    if (Number.isNaN(start.getTime())) return false;
    const diffDays = istCalendarDaysSince(start, now);
    if (diffDays === null) return false;
    return diffDays >= KIT_MONTH_DAYS;
}

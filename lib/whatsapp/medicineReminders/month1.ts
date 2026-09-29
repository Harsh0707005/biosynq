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

/** 1-based day inside the first tracker cycle, or null if Day 1 was never started. Does not wrap into Month 2. */
export function month1CycleDay(
    day1StartDate: Date | string | null | undefined,
    now: Date = new Date(),
): number | null {
    if (!day1StartDate) return null;
    const start = day1StartDate instanceof Date ? day1StartDate : new Date(day1StartDate);
    if (Number.isNaN(start.getTime())) return null;
    const diffDays = istCalendarDaysSince(start, now);
    if (diffDays === null || diffDays < 0) return null;
    return diffDays + 1;
}

/** IST calendar day 30 of the first cycle — the day the completion notice goes out. */
export function isMonth1CompletionDay(
    day1StartDate: Date | string | null | undefined,
    now: Date = new Date(),
): boolean {
    return month1CycleDay(day1StartDate, now) === KIT_MONTH_DAYS;
}

/**
 * True on day 30 and after. Dose reminders run on days 1–29.
 * Day 30 sends the completion notice instead. Users who never started Day 1 have not ended Month 1.
 */
export function month1TrackerHasEnded(
    day1StartDate: Date | string | null | undefined,
    now: Date = new Date(),
): boolean {
    const day = month1CycleDay(day1StartDate, now);
    if (day === null) return false;
    return day >= KIT_MONTH_DAYS;
}

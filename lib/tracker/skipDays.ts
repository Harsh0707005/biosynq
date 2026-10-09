/**
 * Tracker day numbering when days can be skipped.
 *
 * A skipped day is not a tracker day: it has no number, and every day after it moves back by one
 * calendar day. With Day 1 on 3 Oct, Day 11 is 13 Oct; skip 11 Oct and Day 11 becomes 14 Oct.
 * Everything here works on IST calendar day keys ("YYYY-MM-DD").
 */
import { getIstClock } from '@/lib/time/ist';

export const TRACKER_CYCLE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_WALK_DAYS = 3650;

export const isDateKey = (value: unknown): value is string =>
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00+05:30`));

export function addDays(dateKey: string, days: number): string {
    return getIstClock(new Date(Date.parse(`${dateKey}T12:00:00+05:30`) + days * DAY_MS)).dateKey;
}

export const startKeyOf = (day1StartDate: Date | string): string => getIstClock(new Date(day1StartDate)).dateKey;

/** The calendar date of the nth tracker day (1-based, counting from Day 1, never landing on a skip). */
export function dateKeyForRunningDay(startKey: string, skips: ReadonlySet<string>, n: number): string {
    let key = startKey;
    let count = 0;
    for (let i = 0; i < MAX_WALK_DAYS; i++) {
        if (!skips.has(key)) {
            count++;
            if (count === n) return key;
        }
        key = addDays(key, 1);
    }
    return key;
}

export type TrackerPosition = {
    /** Tracker days completed or underway so far, counting from Day 1. 0 before Day 1. */
    runningDay: number;
    /** 0-based month of the tracker the person is in. */
    cycle: number;
    /** 1–30, the day they are on (or, on a skipped day, the one they will be on next). */
    dayInCycle: number;
    todaySkipped: boolean;
};

export function trackerPosition(startKey: string, skips: ReadonlySet<string>, todayKey: string): TrackerPosition {
    let running = 0;
    let key = startKey;
    for (let i = 0; i < MAX_WALK_DAYS && key <= todayKey; i++) {
        if (!skips.has(key)) running++;
        key = addDays(key, 1);
    }
    const todaySkipped = skips.has(todayKey);
    // On a skipped day the next real day is the one coming up, so that is the cell to point at.
    const ref = Math.max(1, todaySkipped ? running + 1 : running);
    return {
        runningDay: running,
        cycle: Math.floor((ref - 1) / TRACKER_CYCLE_DAYS),
        dayInCycle: ((ref - 1) % TRACKER_CYCLE_DAYS) + 1,
        todaySkipped,
    };
}

/** Indian Standard Time helpers — all medicine reminder scheduling uses Asia/Kolkata. */

export const IST_TIMEZONE = 'Asia/Kolkata';

export type IstClock = {
    /** Calendar date in IST as YYYY-MM-DD */
    dateKey: string;
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    /** Minutes since midnight IST */
    minutesSinceMidnight: number;
};

function partsFromDate(date: Date): Record<string, string> {
    const fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: IST_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    });
    const out: Record<string, string> = {};
    for (const p of fmt.formatToParts(date)) {
        if (p.type !== 'literal') out[p.type] = p.value;
    }
    return out;
}

/** Current (or given) instant broken into IST calendar + clock fields. */
export function getIstClock(date: Date = new Date()): IstClock {
    const p = partsFromDate(date);
    const year = Number(p.year);
    const month = Number(p.month);
    const day = Number(p.day);
    let hour = Number(p.hour);
    // Some engines emit "24" for midnight under hourCycle h23 — normalize.
    if (hour === 24) hour = 0;
    const minute = Number(p.minute);
    return {
        dateKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        year,
        month,
        day,
        hour,
        minute,
        minutesSinceMidnight: hour * 60 + minute,
    };
}

/** Parse "HH:MM" (24h) to minutes since midnight, or null if invalid. */
export function hhmmToMinutes(hhmm: string): number | null {
    const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) {
        return null;
    }
    return h * 60 + min;
}

/**
 * True when the current IST clock is inside [targetHHMM, targetHHMM + windowMinutes).
 * Used by the every-15-min cron so a target like 08:00 fires on the 08:00 tick.
 */
export function isWithinIstWindow(
    targetHHMM: string,
    windowMinutes = 15,
    now: Date = new Date()
): boolean {
    const target = hhmmToMinutes(targetHHMM);
    if (target === null) return false;
    const clock = getIstClock(now);
    const end = target + windowMinutes;
    return clock.minutesSinceMidnight >= target && clock.minutesSinceMidnight < end;
}

/** Yesterday's IST dateKey relative to `now`. */
export function previousIstDateKey(now: Date = new Date()): string {
    const clock = getIstClock(now);
    // Construct noon UTC on that IST calendar day then subtract 24h — stable across DST (IST has none).
    const noonUtcMs = Date.parse(`${clock.dateKey}T12:00:00+05:30`) - 24 * 60 * 60 * 1000;
    return getIstClock(new Date(noonUtcMs)).dateKey;
}

/**
 * After this IST clock time, the entire next IST calendar day is closed for booking.
 * 22:00 IST = 10:00 PM Asia/Kolkata.
 */
export const BOOKING_NEXT_DAY_CUTOFF_HHMM_IST = '22:00';

/**
 * Home blood collections close earlier than consultations: the phlebotomist rosters for the next
 * morning are fixed by 8 PM, so after that the whole of tomorrow is unavailable.
 * 20:00 IST = 8:00 PM Asia/Kolkata.
 */
export const BLOOD_TEST_NEXT_DAY_CUTOFF_HHMM_IST = '20:00';

/** Shift an IST YYYY-MM-DD by whole calendar days (IST has no DST). */
export function addIstCalendarDays(dateKey: string, days: number): string {
    const noonUtcMs = Date.parse(`${dateKey}T12:00:00+05:30`) + days * 24 * 60 * 60 * 1000;
    if (!Number.isFinite(noonUtcMs)) return dateKey;
    return getIstClock(new Date(noonUtcMs)).dateKey;
}

/** Tomorrow's IST dateKey relative to `now`. */
export function nextIstDateKey(now: Date = new Date()): string {
    return addIstCalendarDays(getIstClock(now).dateKey, 1);
}

/**
 * True when `slotDateKey` (YYYY-MM-DD in IST) is tomorrow and current IST time is at/past 22:00.
 * Today and any day after tomorrow are never blocked by this rule.
 * Evaluated against `now` at call time — do not cache across requests.
 */
export function isBookingDateBlockedByNextDayCutoff(
    slotDateKey: string,
    now: Date = new Date(),
    cutoffHHMM: string = BOOKING_NEXT_DAY_CUTOFF_HHMM_IST
): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(slotDateKey)) return false;
    const cutoff = hhmmToMinutes(cutoffHHMM);
    if (cutoff === null) return false;
    const clock = getIstClock(now);
    if (clock.minutesSinceMidnight < cutoff) return false;
    return slotDateKey === nextIstDateKey(now);
}

/** Same rule as above with the earlier blood-collection cutoff (8 PM IST). */
export function isBloodTestDateBlocked(slotDateKey: string, now: Date = new Date()): boolean {
    return isBookingDateBlockedByNextDayCutoff(slotDateKey, now, BLOOD_TEST_NEXT_DAY_CUTOFF_HHMM_IST);
}

/**
 * The first IST date a home collection can be booked for: tomorrow, or the day after once
 * tomorrow has closed. Today is never offered.
 */
export function earliestBloodTestDateKey(now: Date = new Date()): string {
    const tomorrow = nextIstDateKey(now);
    return isBloodTestDateBlocked(tomorrow, now) ? addIstCalendarDays(tomorrow, 1) : tomorrow;
}

/**
 * Parse a booking date string into an IST YYYY-MM-DD key.
 * Accepts ISO dates and common free-form forms (e.g. "20 June 2026").
 */
export function parseBookingDateToIstKey(input: string): string | null {
    const raw = input.trim();
    if (!raw) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    // Anchor at IST noon so the calendar day does not flip near UTC midnight.
    const parsed = Date.parse(`${raw} 12:00:00 GMT+0530`);
    if (!Number.isFinite(parsed)) return null;
    return getIstClock(new Date(parsed)).dateKey;
}

/**
 * Parse free-form workout time replies into "HH:MM" 24h IST.
 * Accepts: "6pm", "18:00", "6:30 PM", "1830", etc.
 */
export function parseWorkoutTimeToHHMM(input: string): string | null {
    const raw = input.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!raw) return null;

    // 24h HH:MM or H:MM
    const colon24 = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(raw);
    if (colon24) {
        return `${colon24[1].padStart(2, '0')}:${colon24[2]}`;
    }

    // Compact 24h HHmm
    const compact = /^([01]?\d|2[0-3])([0-5]\d)$/.exec(raw.replace(':', ''));
    if (compact && raw.replace(/\D/g, '').length >= 3) {
        return `${compact[1].padStart(2, '0')}:${compact[2]}`;
    }

    // 12h with am/pm
    const ampm = /^(\d{1,2})(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)$/i.exec(raw);
    if (ampm) {
        let h = Number(ampm[1]);
        const min = ampm[2] ? Number(ampm[2]) : 0;
        const isPm = ampm[3].toLowerCase().startsWith('p');
        if (h < 1 || h > 12 || min > 59) return null;
        if (isPm && h !== 12) h += 12;
        if (!isPm && h === 12) h = 0;
        return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    }

    // Bare hour 1–12 → assume PM for workout hours 1–6, AM for 7–11, noon/midnight ambiguous skip
    const bare = /^(\d{1,2})$/.exec(raw);
    if (bare) {
        const h = Number(bare[1]);
        if (h >= 5 && h <= 11) return `${String(h).padStart(2, '0')}:00`;
        if (h >= 1 && h <= 4) return `${String(h + 12).padStart(2, '0')}:00`;
        if (h >= 13 && h <= 23) return `${String(h).padStart(2, '0')}:00`;
    }

    return null;
}

/** Format "HH:MM" for user-facing confirmation (e.g. "6:30 PM"). */
export function formatHHMMFriendly(hhmm: string): string {
    const mins = hhmmToMinutes(hhmm);
    if (mins === null) return hhmm;
    const h24 = Math.floor(mins / 60);
    const m = mins % 60;
    const suffix = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/**
 * The instant a collection slot starts, read as India time whatever the server's own zone is.
 * `slotTime` is a window such as "07:00 AM - 09:00 AM" (or "9:00 AM"); only its start counts.
 * (`new Date("2026-10-22 07:00 AM")` is read in the server's zone, which is UTC, so a 7 AM slot
 * used to be stored as 12:30 PM.)
 */
export function slotStartToDate(dateKey: string, slotTime: string): Date {
    const start = slotTime.split(' - ')[0]!.trim();
    const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i.exec(start);
    if (m) {
        let hour = Number(m[1]);
        const meridiem = m[3]?.toUpperCase();
        if (meridiem === 'PM' && hour < 12) hour += 12;
        if (meridiem === 'AM' && hour === 12) hour = 0;
        const d = new Date(`${dateKey}T${String(hour).padStart(2, '0')}:${m[2]}:00+05:30`);
        if (!Number.isNaN(d.getTime())) return d;
    }
    const fallback = new Date(`${dateKey}T09:00:00+05:30`);
    return Number.isNaN(fallback.getTime()) ? new Date() : fallback;
}

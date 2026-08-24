/**
 * Unit tests for next-day booking cutoff (22:00 IST).
 * Run: npx tsx --test lib/time/ist.bookingCutoff.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    addIstCalendarDays,
    getIstClock,
    isBookingDateBlockedByNextDayCutoff,
    nextIstDateKey,
    parseBookingDateToIstKey,
} from './ist';

describe('nextIstDateKey / addIstCalendarDays', () => {
    it('returns the following IST calendar day', () => {
        // 2026-08-27 21:30 IST = 2026-08-27 16:00 UTC
        const now = new Date('2026-08-27T16:00:00.000Z');
        assert.equal(getIstClock(now).dateKey, '2026-08-27');
        assert.equal(nextIstDateKey(now), '2026-08-28');
        assert.equal(addIstCalendarDays('2026-08-27', 2), '2026-08-29');
    });
});

describe('isBookingDateBlockedByNextDayCutoff', () => {
    it('does not block tomorrow before 22:00 IST', () => {
        // 2026-08-27 21:59 IST = 16:29 UTC
        const now = new Date('2026-08-27T16:29:00.000Z');
        assert.equal(getIstClock(now).hour, 21);
        assert.equal(getIstClock(now).minute, 59);
        assert.equal(isBookingDateBlockedByNextDayCutoff('2026-08-28', now), false);
        assert.equal(isBookingDateBlockedByNextDayCutoff('2026-08-27', now), false);
        assert.equal(isBookingDateBlockedByNextDayCutoff('2026-08-29', now), false);
    });

    it('blocks the entire next IST day at and after 22:00 IST', () => {
        // 2026-08-27 22:00 IST = 16:30 UTC
        const atCutoff = new Date('2026-08-27T16:30:00.000Z');
        assert.equal(getIstClock(atCutoff).hour, 22);
        assert.equal(getIstClock(atCutoff).minute, 0);
        assert.equal(isBookingDateBlockedByNextDayCutoff('2026-08-28', atCutoff), true);
        assert.equal(isBookingDateBlockedByNextDayCutoff('2026-08-27', atCutoff), false);
        assert.equal(isBookingDateBlockedByNextDayCutoff('2026-08-29', atCutoff), false);

        // 2026-08-27 23:45 IST = 18:15 UTC
        const late = new Date('2026-08-27T18:15:00.000Z');
        assert.equal(isBookingDateBlockedByNextDayCutoff('2026-08-28', late), true);
    });

    it('rejects non YYYY-MM-DD keys without throwing', () => {
        const now = new Date('2026-08-27T16:30:00.000Z');
        assert.equal(isBookingDateBlockedByNextDayCutoff('28 Aug 2026', now), false);
        assert.equal(isBookingDateBlockedByNextDayCutoff('', now), false);
    });
});

describe('parseBookingDateToIstKey', () => {
    it('passes through ISO dates and parses free-form IST dates', () => {
        assert.equal(parseBookingDateToIstKey('2026-08-28'), '2026-08-28');
        assert.equal(parseBookingDateToIstKey('20 June 2026'), '2026-06-20');
        assert.equal(parseBookingDateToIstKey(''), null);
    });
});

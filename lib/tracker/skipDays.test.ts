/** Run: npx tsx --test lib/tracker/skipDays.test.ts */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { dateKeyForRunningDay, trackerPosition } from './skipDays';

describe('tracker with skipped days', () => {
    it('without skips, Day 11 of a 3 Oct start is 13 Oct', () => {
        assert.equal(dateKeyForRunningDay('2026-10-03', new Set(), 11), '2026-10-13');
    });
    it('skipping 11 Oct moves Day 9 to 12 Oct and Day 11 to 14 Oct', () => {
        const skips = new Set(['2026-10-11']);
        assert.equal(dateKeyForRunningDay('2026-10-03', skips, 8), '2026-10-10');
        assert.equal(dateKeyForRunningDay('2026-10-03', skips, 9), '2026-10-12');
        assert.equal(dateKeyForRunningDay('2026-10-03', skips, 11), '2026-10-14');
    });
    it('today is a day later after a skip', () => {
        const skips = new Set(['2026-10-11']);
        assert.equal(trackerPosition('2026-10-03', new Set(), '2026-10-13').dayInCycle, 11);
        assert.equal(trackerPosition('2026-10-03', skips, '2026-10-13').dayInCycle, 10);
        assert.equal(trackerPosition('2026-10-03', skips, '2026-10-14').dayInCycle, 11);
    });
    it('on a skipped day the next day is the one pointed at', () => {
        const p = trackerPosition('2026-10-03', new Set(['2026-10-11']), '2026-10-11');
        assert.equal(p.todaySkipped, true);
        assert.equal(p.dayInCycle, 9);
    });
    it('rolls into the second month at day 31, later with skips', () => {
        assert.equal(trackerPosition('2026-10-01', new Set(), '2026-10-31').cycle, 1);
        assert.equal(trackerPosition('2026-10-01', new Set(['2026-10-05']), '2026-10-31').cycle, 0);
    });
});

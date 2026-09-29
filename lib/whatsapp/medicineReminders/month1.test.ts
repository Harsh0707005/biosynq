/**
 * Run: npx tsx --test lib/whatsapp/medicineReminders/month1.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isMonth1CompletionDay, month1TrackerHasEnded } from './month1';

const start = new Date('2026-08-01T00:00:00+05:30');

describe('month1TrackerHasEnded', () => {
    it('is false when Day 1 was never started', () => {
        assert.equal(month1TrackerHasEnded(null, new Date('2026-09-15T10:00:00+05:30')), false);
    });

    it('is false on Month 1 day 29', () => {
        assert.equal(month1TrackerHasEnded(start, new Date('2026-08-29T23:00:00+05:30')), false);
    });

    it('is true on Month 1 day 30, when dose reminders stop', () => {
        assert.equal(month1TrackerHasEnded(start, new Date('2026-08-30T09:00:00+05:30')), true);
    });

    it('is true on the first IST day after Month 1', () => {
        assert.equal(month1TrackerHasEnded(start, new Date('2026-08-31T00:30:00+05:30')), true);
    });
});

describe('isMonth1CompletionDay', () => {
    it('is true only on day 30', () => {
        assert.equal(isMonth1CompletionDay(start, new Date('2026-08-29T12:00:00+05:30')), false);
        assert.equal(isMonth1CompletionDay(start, new Date('2026-08-30T09:00:00+05:30')), true);
        assert.equal(isMonth1CompletionDay(start, new Date('2026-08-31T09:00:00+05:30')), false);
    });
});

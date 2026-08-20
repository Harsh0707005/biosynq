/**
 * Unit tests for Month 2 Review & Pay timing.
 * Run: npx tsx --test lib/payment/month2Eligibility.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    calendarDaysElapsedSince,
    isMonth2ReviewEligible,
    resolveDay1ConfirmedAt,
} from './month2Eligibility';

describe('resolveDay1ConfirmedAt', () => {
    it('prefers Order.day1ConfirmedAt over User.day1StartDate', () => {
        const orderAt = new Date('2026-03-01T00:00:00.000Z');
        const userAt = new Date('2026-02-01T00:00:00.000Z');
        const resolved = resolveDay1ConfirmedAt([orderAt], userAt);
        assert.equal(resolved?.toISOString(), orderAt.toISOString());
    });

    it('falls back to User.day1StartDate when no order confirmation exists', () => {
        const userAt = new Date('2026-02-01T00:00:00.000Z');
        const resolved = resolveDay1ConfirmedAt([null, undefined], userAt);
        assert.equal(resolved?.toISOString(), userAt.toISOString());
    });

    it('returns null when Day 1 was never confirmed', () => {
        assert.equal(resolveDay1ConfirmedAt([null], null), null);
    });
});

describe('isMonth2ReviewEligible', () => {
    const now = new Date('2026-04-01T12:00:00.000Z');

    it('is false before any paid kit (Month 1, not Month 2)', () => {
        assert.equal(
            isMonth2ReviewEligible({
                paidKitCount: 0,
                day1ConfirmedAts: [now],
                now,
            }),
            false,
        );
    });

    it('is false when Day 1 is not confirmed, even with one paid kit', () => {
        assert.equal(
            isMonth2ReviewEligible({
                paidKitCount: 1,
                day1ConfirmedAts: [null],
                day1StartDate: null,
                now,
            }),
            false,
        );
    });

    it('is false before 25 days have elapsed since Day 1', () => {
        const day1 = new Date('2026-03-08T12:00:00.000Z'); // 24 days before now
        assert.equal(calendarDaysElapsedSince(day1, now), 24);
        assert.equal(
            isMonth2ReviewEligible({
                paidKitCount: 1,
                day1ConfirmedAts: [day1],
                now,
            }),
            false,
        );
    });

    it('is true at 25 days after Day 1 with exactly one paid kit', () => {
        const day1 = new Date('2026-03-07T12:00:00.000Z');
        assert.equal(calendarDaysElapsedSince(day1, now), 25);
        assert.equal(
            isMonth2ReviewEligible({
                paidKitCount: 1,
                day1ConfirmedAts: [day1],
                now,
            }),
            true,
        );
    });
});

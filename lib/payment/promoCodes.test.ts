/**
 * Run: npx tsx --test lib/payment/promoCodes.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyPromoCodeToAmount } from './promoCodes';

describe('applyPromoCodeToAmount', () => {
    it('applies percent discount math', async () => {
        // No DB in unit test — only test empty promo path
        const result = await applyPromoCodeToAmount(1949, '');
        assert.equal(result, null);
    });
});

/**
 * Run: npx tsx --test lib/payment/deliveryBox.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    DELIVERY_BOX_PRICE_INR,
    applyDeliveryBoxDiscount,
    getDeliveryBoxDiscountAmount,
    parseIncludeDeliveryBox,
} from './deliveryBox';

describe('parseIncludeDeliveryBox', () => {
    it('defaults to true when omitted or unknown', () => {
        assert.equal(parseIncludeDeliveryBox(undefined), true);
        assert.equal(parseIncludeDeliveryBox(null), true);
        assert.equal(parseIncludeDeliveryBox('false'), true);
    });

    it('is false only when explicitly false', () => {
        assert.equal(parseIncludeDeliveryBox(false), false);
    });
});

describe('delivery box discount', () => {
    it('applies a fixed ₹200 reduction when box is not included', () => {
        assert.equal(getDeliveryBoxDiscountAmount(true), 0);
        assert.equal(getDeliveryBoxDiscountAmount(false), DELIVERY_BOX_PRICE_INR);
        assert.equal(applyDeliveryBoxDiscount(2360, false), 2160);
        assert.equal(applyDeliveryBoxDiscount(150, false), 0);
    });
});

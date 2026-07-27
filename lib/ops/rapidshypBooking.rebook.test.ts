/**
 * Unit tests for RapidShyp rebook helpers (node:test — no jest/vitest in this repo).
 * Run: npx tsx --test lib/ops/rapidshypBooking.rebook.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRebookSellerOrderId,
  isEligibleForRapidShypRebook,
} from './rapidshypBooking';

describe('buildRebookSellerOrderId', () => {
  it('appends -R1 for the first rebook attempt', () => {
    assert.equal(buildRebookSellerOrderId('UV-ORD-20260101-00001', 1), 'UV-ORD-20260101-00001-R1');
  });

  it('increments the suffix for later rebooks', () => {
    assert.equal(buildRebookSellerOrderId('UV-ORD-20260101-00001', 2), 'UV-ORD-20260101-00001-R2');
    assert.equal(buildRebookSellerOrderId('UV-ORD-20260101-00001', 3), 'UV-ORD-20260101-00001-R3');
  });

  it('clamps non-positive attempts to R1', () => {
    assert.equal(buildRebookSellerOrderId('ORDER', 0), 'ORDER-R1');
    assert.equal(buildRebookSellerOrderId('ORDER', -2), 'ORDER-R1');
  });
});

describe('isEligibleForRapidShypRebook', () => {
  it('allows rebook when a prior shipment exists (including cancelled on RapidShyp)', () => {
    const result = isEligibleForRapidShypRebook({
      rapidshypShipment: {
        shipmentId: 'ship-1',
        awb: 'AWB123',
        awbGenerated: true,
        courierName: 'X',
        parentCourierName: null,
        labelURL: null,
        manifestURL: null,
        paymentMethod: 'PREPAID',
        collectableAmount: null,
      },
      rapidshypBookingError: null,
    });
    assert.equal(result.ok, true);
  });

  it('allows rebook when a prior booking error exists', () => {
    const result = isEligibleForRapidShypRebook({
      rapidshypShipment: null,
      rapidshypBookingError: 'RapidShyp booking failed',
    });
    assert.equal(result.ok, true);
  });

  it('rejects rebook when there is no prior attempt', () => {
    const result = isEligibleForRapidShypRebook({
      rapidshypShipment: null,
      rapidshypBookingError: null,
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /No prior RapidShyp booking/);
    }
  });
});

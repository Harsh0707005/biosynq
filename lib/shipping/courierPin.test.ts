/**
 * Unit tests for courier pin fields on booking request builders.
 * Run: npx tsx --test lib/shipping/courierPin.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildRapidShypRequestBody } from './rapidshyp';
import { buildNimbusPostRequestBody } from './nimbuspost';

const rapidBase = {
  sellerOrderId: 'UV-TEST-1',
  orderDate: '2026-08-01',
  totalOrderValue: 1999,
  pickupAddressName: 'Home',
  shippingName: 'Asha Rao',
  shippingPhone: '9876543210',
  shippingPincode: '560001',
  shippingAddressLine1: '12 MG Road',
  items: [{ itemName: 'Kit', units: 1, tax: 0 }],
  packageDetails: {
    packageWeight: 500,
    packageLength: 20,
    packageBreadth: 15,
    packageHeight: 10,
  },
};

const nimbusBase = {
  orderNumber: 'UV-TEST-1',
  totalOrderValue: 1999,
  warehouseId: 'WH-001',
  shippingName: 'Asha Rao',
  shippingPhone: '9876543210',
  shippingPincode: '560001',
  shippingAddressLine1: '12 MG Road',
  items: [{ name: 'Kit', sku: 'KIT-1', qty: 1, price: 1999 }],
  packageDetails: {
    packageWeight: 500,
    packageLength: 20,
    packageBreadth: 15,
    packageHeight: 10,
  },
};

describe('buildRapidShypRequestBody courier pin', () => {
  it('omits courier_code when not provided', () => {
    const body = buildRapidShypRequestBody(rapidBase);
    assert.equal('courier_code' in body, false);
  });

  it('includes courier_code when provided', () => {
    const body = buildRapidShypRequestBody({ ...rapidBase, courierCode: '7001' });
    assert.equal(body.courier_code, '7001');
  });

  it('trims courier_code and skips blank', () => {
    const blank = buildRapidShypRequestBody({ ...rapidBase, courierCode: '   ' });
    assert.equal('courier_code' in blank, false);
    const trimmed = buildRapidShypRequestBody({ ...rapidBase, courierCode: ' 6001 ' });
    assert.equal(trimmed.courier_code, '6001');
  });
});

describe('buildNimbusPostRequestBody courier pin', () => {
  it('omits courier_id when not provided', () => {
    const body = buildNimbusPostRequestBody(nimbusBase);
    assert.equal('courier_id' in body, false);
  });

  it('includes courier_id when provided', () => {
    const body = buildNimbusPostRequestBody({
      ...nimbusBase,
      courierId: '6a55be47d64fe458b946295e',
    });
    assert.equal(body.courier_id, '6a55be47d64fe458b946295e');
  });

  it('trims courier_id and skips blank', () => {
    const blank = buildNimbusPostRequestBody({ ...nimbusBase, courierId: '  ' });
    assert.equal('courier_id' in blank, false);
  });
});

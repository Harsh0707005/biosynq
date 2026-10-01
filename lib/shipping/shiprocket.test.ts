/**
 * Shiprocket request building and response reading.
 * Run: npx tsx --test lib/shipping/shiprocket.test.ts
 *
 * Booking is three calls behind one result, so the parts worth pinning are the body we send
 * (a bad one is rejected, or worse, ships to the wrong place) and how we read a half-finished
 * booking back: an order created but no AWB assigned leaves a real order sitting in Shiprocket.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildShiprocketRequestBody,
    parseShipmentFromResponse,
    errorMessageFromResponse,
    normalizeIndianPhone,
    type ShiprocketBookingInput,
} from './shiprocket';

const base: ShiprocketBookingInput = {
    sellerOrderId: 'UV-ORD1113-0221',
    orderDate: '2026-10-01 11:30',
    pickupLocation: 'Home',
    totalOrderValue: 2000,
    shippingName: 'Asha Rao',
    shippingPhone: '9876543210',
    shippingPincode: '560001',
    shippingAddressLine1: '12 MG Road',
    shippingCity: 'Bengaluru',
    shippingState: 'Karnataka',
    items: [{ itemName: 'Kit', sku: 'KIT-1', units: 1, sellingPrice: 2000 }],
    packageDetails: { packageWeight: 500, packageLength: 20, packageBreadth: 15, packageHeight: 10 },
};

describe('buildShiprocketRequestBody', () => {
    it('sends the fields Shiprocket requires', () => {
        const body = buildShiprocketRequestBody(base);
        assert.equal(body.order_id, 'UV-ORD1113-0221');
        assert.equal(body.pickup_location, 'Home');
        assert.equal(body.billing_customer_name, 'Asha Rao');
        assert.equal(body.billing_pincode, '560001');
        assert.equal(body.billing_country, 'India');
        assert.equal(body.payment_method, 'Prepaid');
        assert.equal(body.shipping_is_billing, true);
        assert.equal(body.sub_total, 2000);
    });

    it('converts grams to the kilograms Shiprocket expects', () => {
        assert.equal(buildShiprocketRequestBody(base).weight, 0.5);
        assert.equal(
            buildShiprocketRequestBody({
                ...base,
                packageDetails: { ...base.packageDetails, packageWeight: 1250 },
            }).weight,
            1.25,
        );
    });

    it('keeps centimetres as they are', () => {
        const body = buildShiprocketRequestBody(base);
        assert.equal(body.length, 20);
        assert.equal(body.breadth, 15);
        assert.equal(body.height, 10);
    });

    it('maps items to the order_items shape', () => {
        const body = buildShiprocketRequestBody({
            ...base,
            items: [
                { itemName: 'Vitamin D', sku: 'VD-1', units: 1, sellingPrice: 1200 },
                { itemName: 'Magnesium', sku: 'MG-1', units: 2, sellingPrice: 800 },
            ],
        });
        assert.deepEqual(body.order_items, [
            { name: 'Vitamin D', sku: 'VD-1', units: 1, selling_price: 1200 },
            { name: 'Magnesium', sku: 'MG-1', units: 2, selling_price: 800 },
        ]);
    });

    it('strips a country code off the phone', () => {
        assert.equal(buildShiprocketRequestBody({ ...base, shippingPhone: '+91 98765 43210' }).billing_phone, '9876543210');
    });

    // Each of these would be accepted by Shiprocket and then fail at pickup or delivery.
    it('refuses a phone that is not an Indian mobile', () => {
        assert.throws(() => buildShiprocketRequestBody({ ...base, shippingPhone: '12345' }), /not a valid Indian mobile/);
    });

    it('refuses a pincode that is not six digits', () => {
        assert.throws(() => buildShiprocketRequestBody({ ...base, shippingPincode: '56001' }), /not 6 digits/);
    });

    it('refuses a parcel with no weight', () => {
        assert.throws(
            () => buildShiprocketRequestBody({ ...base, packageDetails: { ...base.packageDetails, packageWeight: 0 } }),
            /weight must be greater than 0/,
        );
    });

    it('refuses an empty order', () => {
        assert.throws(() => buildShiprocketRequestBody({ ...base, items: [] }), /At least one order item/);
    });

    it('refuses to book without a pickup location', () => {
        assert.throws(() => buildShiprocketRequestBody({ ...base, pickupLocation: '  ' }), /pickup location/i);
    });
});

describe('parseShipmentFromResponse', () => {
    const booked = {
        create: { order_id: 909090, shipment_id: 808080, status: 'NEW' },
        awb: { response: { data: { awb_code: 'SR12345678', courier_name: 'Delhivery Surface', courier_company_id: 14, shipment_id: 808080 } } },
        label: { label_created: 1, label_url: 'https://label.example/sr.pdf' },
    };

    it('reads the booking out of three nested responses', () => {
        const shipment = parseShipmentFromResponse(booked);
        assert.equal(shipment?.orderId, '909090');
        assert.equal(shipment?.shipmentId, '808080');
        assert.equal(shipment?.awb, 'SR12345678');
        assert.equal(shipment?.courierName, 'Delhivery Surface');
        assert.equal(shipment?.courierId, '14');
        assert.equal(shipment?.labelURL, 'https://label.example/sr.pdf');
    });

    it('builds a tracking URL from the AWB, since Shiprocket returns none', () => {
        assert.equal(parseShipmentFromResponse(booked)?.trackingURL, 'https://shiprocket.co/tracking/SR12345678');
    });

    it('still reports the order when the label step failed', () => {
        const shipment = parseShipmentFromResponse({ ...booked, label: { _error: 'timeout' } });
        assert.equal(shipment?.awb, 'SR12345678');
        assert.equal(shipment?.labelURL, '');
    });

    it('returns nothing when no order was created', () => {
        assert.equal(parseShipmentFromResponse({ awb: {} }), null);
    });
});

describe('errorMessageFromResponse', () => {
    it('says when the order exists but has no AWB', () => {
        const message = errorMessageFromResponse({
            httpStatus: 400,
            raw: {
                create: { order_id: 909090, shipment_id: 808080 },
                awb: { message: 'Courier not serviceable' },
                _stage: 'assign_awb',
            },
            success: false,
        });
        assert.match(message, /Courier not serviceable/);
        assert.match(message, /assigning an AWB/);
    });

    it('surfaces a field validation error', () => {
        const message = errorMessageFromResponse({
            httpStatus: 422,
            raw: { create: { errors: { billing_pincode: ['The billing pincode field is required.'] } } },
            success: false,
        });
        assert.match(message, /billing_pincode: The billing pincode field is required\./);
    });

    it('falls back to the status code when the body says nothing', () => {
        assert.match(errorMessageFromResponse({ httpStatus: 500, raw: {}, success: false }), /HTTP 500/);
    });

    it('reports a dev-mode block as the failure it is', () => {
        const message = errorMessageFromResponse({
            httpStatus: 403,
            raw: { status: 'FAILED', message: 'shiprocket_booking is disabled on the dev environment (DEV_SAFE_MODE).' },
            success: false,
        });
        assert.match(message, /DEV_SAFE_MODE/);
    });
});

describe('normalizeIndianPhone', () => {
    it('accepts the formats people and browsers produce', () => {
        for (const input of ['9876543210', '+919876543210', '91 98765 43210', '09876543210']) {
            assert.equal(normalizeIndianPhone(input), '9876543210', input);
        }
    });

    it('refuses what is not a mobile', () => {
        for (const input of ['1234567890', '98765', '']) {
            assert.equal(normalizeIndianPhone(input), null, input);
        }
    });
});

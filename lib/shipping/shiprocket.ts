/**
 * Shiprocket, the third courier alongside RapidShyp and NimbusPost.
 *
 * Two things make it different from those two. It authenticates by exchanging an email and
 * password for a token that lasts ten days, rather than sending a static key on every call, so
 * there is a token cache here that the other adapters have no need for. And booking is three
 * calls, not one: create the order, assign an AWB, then ask for a label. The outcome is still
 * reported as a single `{ httpStatus, raw, success }` result so the ops layer above can treat
 * all three couriers the same way.
 */
import { isDevSafeMode, DevSafeModeBlockedError, logDevSafeModeBlock } from '@/lib/env/devSafeMode';
import { buildShiprocketTrackingUrl } from '@/lib/shipping/trackingUrl';

const BASE_URL = 'https://apiv2.shiprocket.in/v1/external';
const LOGIN_URL = `${BASE_URL}/auth/login`;
const CREATE_ORDER_URL = `${BASE_URL}/orders/create/adhoc`;
const ASSIGN_AWB_URL = `${BASE_URL}/courier/assign/awb`;
const GENERATE_LABEL_URL = `${BASE_URL}/courier/generate/label`;
const GENERATE_PICKUP_URL = `${BASE_URL}/courier/generate/pickup`;
const SERVICEABILITY_URL = `${BASE_URL}/courier/serviceability/`;
const PICKUP_LOCATIONS_URL = `${BASE_URL}/settings/company/pickup`;
const CANCEL_ORDER_URL = `${BASE_URL}/orders/cancel`;

/** Same default parcel as the other two couriers, so a booking looks alike whichever is used. */
export const SUGGESTED_PACKAGE = {
    packageWeight: 500,
    packageLength: 20,
    packageBreadth: 15,
    packageHeight: 10,
};

export class ShiprocketConfigError extends Error {}
export class ShiprocketBookingError extends Error {}

export interface ShiprocketOrderItem {
    itemName: string;
    sku: string;
    units: number;
    sellingPrice: number;
}

export interface ShiprocketPackageDetails {
    /** Grams, as typed in the ops panel. Shiprocket wants kilograms, converted on the way out. */
    packageWeight: number;
    packageLength: number;
    packageBreadth: number;
    packageHeight: number;
}

export interface ShiprocketBookingInput {
    sellerOrderId: string;
    /** YYYY-MM-DD HH:mm, which is the format Shiprocket documents. */
    orderDate: string;
    pickupLocation: string;
    totalOrderValue: number;
    shippingName: string;
    shippingPhone: string;
    shippingPincode: string;
    shippingAddressLine1: string;
    shippingAddressLine2?: string;
    shippingCity?: string;
    shippingState?: string;
    shippingEmail?: string;
    items: ShiprocketOrderItem[];
    packageDetails: ShiprocketPackageDetails;
    /** Courier chosen in the panel. Null lets Shiprocket's own rules pick. */
    courierId?: string | null;
}

export type ShiprocketRequestBody = Record<string, unknown>;

export interface ShiprocketShipment {
    orderId: string;
    shipmentId: string;
    awb: string;
    courierName: string;
    courierId: string;
    labelURL: string;
    trackingURL: string;
    /** Set once a pickup has been requested; Shiprocket returns the scheduled date. */
    pickupScheduledDate?: string;
    paymentMethod: string;
}

export interface ShiprocketSendResult {
    httpStatus: number;
    raw: Record<string, unknown>;
    success: boolean;
}

export interface ShiprocketPickupLocation {
    id: string;
    /** The label sent as `pickup_location`; Shiprocket matches on this string, not the id. */
    name: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
    phone: string;
    contactName: string;
    isPrimary: boolean;
}

export interface ShiprocketRateQuote {
    courierId: string;
    courierName: string;
    totalFreightInr: number;
    codChargesInr: number;
    etd: string;
    estimatedDeliveryDays: string;
    rating: number | null;
}

export interface ShiprocketRatesInput {
    pickupPincode: string;
    deliveryPincode: string;
    weightKg: number;
    cod?: boolean;
    declaredValue?: number;
}

export interface ShiprocketRatesResult {
    ok: boolean;
    quotes: ShiprocketRateQuote[];
    cheapest: ShiprocketRateQuote | null;
    error?: string;
    raw?: Record<string, unknown>;
}

export function normalizeIndianPhone(raw: string): string | null {
    const digits = (raw || '').replace(/\D/g, '');
    const local = digits.length > 10 ? digits.slice(-10) : digits;
    return /^[6-9]\d{9}$/.test(local) ? local : null;
}

export function extractPincode(text: string | null | undefined): string | null {
    const match = (text || '').match(/\b\d{6}\b/);
    return match ? match[0] : null;
}

function parseShiprocketResponse(text: string): Record<string, unknown> {
    try {
        return JSON.parse(text) as Record<string, unknown>;
    } catch {
        return { _rawResponseText: text.slice(0, 1000) };
    }
}

/** A blocked call is reported as an ordinary API failure so the caller's error path handles it. */
function devBlockedResult(action: string): ShiprocketSendResult {
    const error = new DevSafeModeBlockedError(action);
    logDevSafeModeBlock(action);
    return {
        httpStatus: 403,
        raw: { status: 'FAILED', message: error.message },
        success: false,
    };
}

// ---------------------------------------------------------------------------
// Token
// ---------------------------------------------------------------------------

/**
 * Shiprocket tokens last ten days. Refreshing at nine keeps a long-running server from being
 * caught out mid-booking, and a 401 clears the cache so the next call logs in again.
 */
const TOKEN_TTL_MS = 9 * 24 * 60 * 60 * 1000;

let cachedToken: { token: string; expiresAt: number } | null = null;

export function clearShiprocketToken(): void {
    cachedToken = null;
}

export async function getShiprocketToken(forceRefresh = false): Promise<string> {
    if (!forceRefresh && cachedToken && cachedToken.expiresAt > Date.now()) {
        return cachedToken.token;
    }

    const email = process.env.SHIPROCKET_EMAIL;
    const password = process.env.SHIPROCKET_PASSWORD;
    if (!email || !password) {
        throw new ShiprocketConfigError('SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD are not set.');
    }

    const res = await fetch(LOGIN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
    });
    const raw = parseShiprocketResponse(await res.text());

    const token = typeof raw.token === 'string' ? raw.token : '';
    if (!res.ok || !token) {
        const message =
            (typeof raw.message === 'string' && raw.message) ||
            (typeof raw._rawResponseText === 'string' && raw._rawResponseText) ||
            `Shiprocket login failed (HTTP ${res.status})`;
        throw new ShiprocketConfigError(message);
    }

    cachedToken = { token, expiresAt: Date.now() + TOKEN_TTL_MS };
    return token;
}

async function shiprocketFetch(
    url: string,
    init: { method: 'GET' | 'POST'; body?: unknown },
): Promise<{ httpStatus: number; raw: Record<string, unknown> }> {
    const send = async (token: string) => {
        const res = await fetch(url, {
            method: init.method,
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: init.body === undefined ? undefined : JSON.stringify(init.body),
        });
        return { res, raw: parseShiprocketResponse(await res.text()) };
    };

    let { res, raw } = await send(await getShiprocketToken());

    // A rejected token is the one failure worth retrying: ours may have been revoked early.
    if (res.status === 401) {
        clearShiprocketToken();
        ({ res, raw } = await send(await getShiprocketToken(true)));
    }

    return { httpStatus: res.status, raw };
}

// ---------------------------------------------------------------------------
// Booking
// ---------------------------------------------------------------------------

export function buildShiprocketRequestBody(input: ShiprocketBookingInput): ShiprocketRequestBody {
    if (!input.pickupLocation?.trim()) {
        throw new ShiprocketConfigError(
            'No Shiprocket pickup location is selected. Choose one in admin settings first.',
        );
    }

    const phone = normalizeIndianPhone(input.shippingPhone);
    if (!phone) {
        throw new ShiprocketBookingError(
            `Shipping phone "${input.shippingPhone}" is not a valid Indian mobile number.`,
        );
    }

    if (!/^\d{6}$/.test(input.shippingPincode || '')) {
        throw new ShiprocketBookingError(`Shipping pincode "${input.shippingPincode}" is not 6 digits.`);
    }

    const { packageWeight, packageLength, packageBreadth, packageHeight } = input.packageDetails;
    for (const [label, value] of [
        ['weight', packageWeight],
        ['length', packageLength],
        ['breadth', packageBreadth],
        ['height', packageHeight],
    ] as const) {
        if (!Number.isFinite(value) || value <= 0) {
            throw new ShiprocketBookingError(`Package ${label} must be greater than 0.`);
        }
    }

    if (input.items.length === 0) {
        throw new ShiprocketBookingError('At least one order item is required.');
    }

    const body: ShiprocketRequestBody = {
        order_id: input.sellerOrderId,
        order_date: input.orderDate,
        pickup_location: input.pickupLocation.trim(),
        billing_customer_name: input.shippingName,
        billing_last_name: '',
        billing_address: input.shippingAddressLine1,
        billing_address_2: input.shippingAddressLine2 || '',
        billing_city: input.shippingCity || '',
        billing_pincode: input.shippingPincode,
        billing_state: input.shippingState || '',
        billing_country: 'India',
        billing_email: input.shippingEmail || '',
        billing_phone: phone,
        shipping_is_billing: true,
        order_items: input.items.map((item) => ({
            name: item.itemName,
            sku: item.sku,
            units: item.units,
            selling_price: item.sellingPrice,
        })),
        // Everything is paid online before it ships, so nothing is ever collected at the door.
        payment_method: 'Prepaid',
        sub_total: input.totalOrderValue,
        // Shiprocket takes kilograms and centimetres.
        weight: Number((input.packageDetails.packageWeight / 1000).toFixed(3)),
        length: packageLength,
        breadth: packageBreadth,
        height: packageHeight,
    };

    return body;
}

/**
 * Create the order, get an AWB, and fetch a label.
 *
 * Reported as one result: `raw` carries each step's response so a booking log row shows exactly
 * where it stopped. A failure to assign an AWB leaves an order sitting in Shiprocket, which is
 * why the error message says so rather than reading as a clean failure.
 */
export async function sendShiprocketBooking(
    body: ShiprocketRequestBody,
    options?: { courierId?: string | null },
): Promise<ShiprocketSendResult> {
    if (isDevSafeMode()) {
        return devBlockedResult('shiprocket_booking');
    }

    const created = await shiprocketFetch(CREATE_ORDER_URL, { method: 'POST', body });
    const createdOk =
        created.httpStatus >= 200 &&
        created.httpStatus < 300 &&
        (created.raw.shipment_id != null || created.raw.order_id != null);

    if (!createdOk) {
        return { httpStatus: created.httpStatus, raw: { create: created.raw }, success: false };
    }

    const shipmentId = created.raw.shipment_id;
    const awbPayload: Record<string, unknown> = { shipment_id: shipmentId };
    if (options?.courierId?.trim()) {
        awbPayload.courier_id = Number(options.courierId.trim());
    }

    const awb = await shiprocketFetch(ASSIGN_AWB_URL, { method: 'POST', body: awbPayload });
    const awbData = readAwbData(awb.raw);

    if (!awbData?.awb_code) {
        return {
            httpStatus: awb.httpStatus,
            raw: { create: created.raw, awb: awb.raw, _stage: 'assign_awb' },
            success: false,
        };
    }

    // A label is a convenience for ops, so a failure here must not fail a booked shipment.
    let label: Record<string, unknown> = {};
    try {
        const labelRes = await shiprocketFetch(GENERATE_LABEL_URL, {
            method: 'POST',
            body: { shipment_id: [shipmentId] },
        });
        label = labelRes.raw;
    } catch (error) {
        label = { _error: error instanceof Error ? error.message : String(error) };
    }

    return {
        httpStatus: awb.httpStatus,
        raw: { create: created.raw, awb: awb.raw, label },
        success: true,
    };
}

/** Ask Shiprocket to schedule the pickup for a booked shipment. */
export async function requestShiprocketPickup(shipmentId: string): Promise<ShiprocketSendResult> {
    if (isDevSafeMode()) {
        return devBlockedResult('shiprocket_pickup');
    }

    const res = await shiprocketFetch(GENERATE_PICKUP_URL, {
        method: 'POST',
        body: { shipment_id: [shipmentId] },
    });
    const success =
        res.httpStatus >= 200 && res.httpStatus < 300 && res.raw.pickup_status !== 0;
    return { httpStatus: res.httpStatus, raw: res.raw, success };
}

/** Cancel a Shiprocket order by its Shiprocket order id. */
export async function cancelShiprocketOrder(orderIds: string[]): Promise<ShiprocketSendResult> {
    if (isDevSafeMode()) {
        return devBlockedResult('shiprocket_cancel');
    }

    const res = await shiprocketFetch(CANCEL_ORDER_URL, {
        method: 'POST',
        body: { ids: orderIds.map((id) => Number(id)).filter((n) => Number.isFinite(n)) },
    });
    return {
        httpStatus: res.httpStatus,
        raw: res.raw,
        success: res.httpStatus >= 200 && res.httpStatus < 300,
    };
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
}

/** The AWB response nests its useful half under `response.data`. */
function readAwbData(raw: Record<string, unknown>): Record<string, unknown> | null {
    const response = asRecord(raw.response);
    return asRecord(response?.data) ?? asRecord(raw.data) ?? null;
}

export function parseShipmentFromResponse(
    raw: Record<string, unknown>,
): ShiprocketShipment | null {
    const create = asRecord(raw.create);
    const awbRaw = asRecord(raw.awb);
    const label = asRecord(raw.label);
    if (!create) return null;

    const awbData = awbRaw ? readAwbData(awbRaw) : null;
    const awb = typeof awbData?.awb_code === 'string' ? awbData.awb_code : String(awbData?.awb_code ?? '');

    return {
        orderId: String(create.order_id ?? ''),
        shipmentId: String(create.shipment_id ?? awbData?.shipment_id ?? ''),
        awb,
        courierName: String(awbData?.courier_name ?? ''),
        courierId: String(awbData?.courier_company_id ?? ''),
        labelURL: typeof label?.label_url === 'string' ? label.label_url : '',
        trackingURL: awb ? buildShiprocketTrackingUrl(awb) : '',
        paymentMethod: 'Prepaid',
    };
}

export function errorMessageFromResponse(result: ShiprocketSendResult): string {
    const { raw, httpStatus } = result;

    const stage = raw._stage === 'assign_awb' ? ' while assigning an AWB' : '';
    const sources = [asRecord(raw.awb), asRecord(raw.create), raw];

    for (const source of sources) {
        if (!source) continue;
        const response = asRecord(source.response);
        const candidates = [
            source.message,
            response?.data,
            source.error,
            source._rawResponseText,
        ];
        for (const candidate of candidates) {
            if (typeof candidate === 'string' && candidate.trim()) {
                return `${candidate.trim()}${stage}`;
            }
        }
        // Validation errors come back as { errors: { field: ["..."] } }.
        const errors = asRecord(source.errors);
        if (errors) {
            const first = Object.entries(errors)
                .map(([field, messages]) =>
                    Array.isArray(messages) ? `${field}: ${messages.join(', ')}` : `${field}: ${String(messages)}`,
                )
                .slice(0, 3)
                .join('; ');
            if (first) return `${first}${stage}`;
        }
    }

    return `Shiprocket booking failed (HTTP ${httpStatus})${stage}`;
}

// ---------------------------------------------------------------------------
// Account resources
// ---------------------------------------------------------------------------

export async function listShiprocketPickupLocations(): Promise<ShiprocketPickupLocation[]> {
    const res = await shiprocketFetch(PICKUP_LOCATIONS_URL, { method: 'GET' });
    if (res.httpStatus < 200 || res.httpStatus >= 300) {
        throw new ShiprocketBookingError(
            `Could not list Shiprocket pickup locations (HTTP ${res.httpStatus}).`,
        );
    }

    const data = asRecord(res.raw.data);
    const addresses = Array.isArray(data?.shipping_address) ? data.shipping_address : [];

    return addresses.flatMap((entry) => {
        const row = asRecord(entry);
        if (!row) return [];
        return [
            {
                id: String(row.id ?? ''),
                name: String(row.pickup_location ?? ''),
                address: [row.address, row.address_2].filter(Boolean).join(', '),
                city: String(row.city ?? ''),
                state: String(row.state ?? ''),
                pincode: String(row.pin_code ?? ''),
                phone: String(row.phone ?? ''),
                contactName: String(row.name ?? ''),
                isPrimary: row.is_primary_location === 1,
            },
        ];
    });
}

export async function fetchShiprocketRates(
    input: ShiprocketRatesInput,
): Promise<ShiprocketRatesResult> {
    try {
        const params = new URLSearchParams({
            pickup_postcode: input.pickupPincode,
            delivery_postcode: input.deliveryPincode,
            weight: String(input.weightKg),
            cod: input.cod ? '1' : '0',
        });
        if (input.declaredValue && input.declaredValue > 0) {
            params.set('declared_value', String(Math.round(input.declaredValue)));
        }

        const res = await shiprocketFetch(`${SERVICEABILITY_URL}?${params.toString()}`, {
            method: 'GET',
        });

        if (res.httpStatus < 200 || res.httpStatus >= 300) {
            return {
                ok: false,
                quotes: [],
                cheapest: null,
                error:
                    (typeof res.raw.message === 'string' && res.raw.message) ||
                    `Shiprocket serviceability failed (HTTP ${res.httpStatus}).`,
                raw: res.raw,
            };
        }

        const data = asRecord(res.raw.data);
        const companies = Array.isArray(data?.available_courier_companies)
            ? data.available_courier_companies
            : [];

        const quotes = companies
            .flatMap((entry) => {
                const row = asRecord(entry);
                if (!row) return [];
                const rate = Number(row.rate ?? row.freight_charge ?? 0);
                if (!Number.isFinite(rate) || rate <= 0) return [];
                return [
                    {
                        courierId: String(row.courier_company_id ?? ''),
                        courierName: String(row.courier_name ?? 'Courier'),
                        totalFreightInr: rate,
                        codChargesInr: Number(row.cod_charges ?? 0) || 0,
                        etd: String(row.etd ?? ''),
                        estimatedDeliveryDays: String(row.estimated_delivery_days ?? ''),
                        rating: Number.isFinite(Number(row.rating)) ? Number(row.rating) : null,
                    },
                ];
            })
            .sort((a, b) => a.totalFreightInr - b.totalFreightInr);

        return { ok: true, quotes, cheapest: quotes[0] ?? null, raw: res.raw };
    } catch (error) {
        return {
            ok: false,
            quotes: [],
            cheapest: null,
            error: error instanceof Error ? error.message : 'Shiprocket rates failed.',
        };
    }
}

/**
 * NimbusPost Partner API v2 courier booking client.
 * Docs: https://api-v2.nimbuspost.com/docs/reference/v2
 *
 * Uses POST /v2/shipments (one-shot create order + book courier + AWB + label).
 * Auth is an API-key pair: x-api-key + x-api-secret.
 *
 * Building the request body is split from sending it so the ops UI can show a
 * confirmation preview of exactly what will be sent before an admin books it.
 */

import { buildNimbusPostTrackingUrl } from '@/lib/shipping/trackingUrl';
import { DevSafeModeBlockedError, isDevSafeMode, logDevSafeModeBlock } from '@/lib/env/devSafeMode';

const NIMBUSPOST_BASE_URL = 'https://api-v2.nimbuspost.com';
const NIMBUSPOST_SHIPMENTS_URL = `${NIMBUSPOST_BASE_URL}/v2/shipments`;
const NIMBUSPOST_WAREHOUSES_URL = `${NIMBUSPOST_BASE_URL}/v2/warehouses`;
/** Rate + serviceability. Docs: https://api-v2.nimbuspost.com/docs/reference/v2 (POST /v2/serviceability). */
const NIMBUSPOST_SERVICEABILITY_URL = `${NIMBUSPOST_BASE_URL}/v2/serviceability`;
/** Outbound webhook subscriptions. Docs: https://api-v2.nimbuspost.com/docs/reference/webhooks */
const NIMBUSPOST_WEBHOOKS_URL = `${NIMBUSPOST_BASE_URL}/v2/webhooks`;

export const NIMBUSPOST_TRACKING_EVENTS = [
  'order.updated',
  'tracking.updated',
] as const;

/** Suggested starting values shown (editable) in the ops booking modal — not sent as-is. */
export const SUGGESTED_PACKAGE = {
  packageWeight: 500, // gm
  packageLength: 20, // cm
  packageBreadth: 15, // cm
  packageHeight: 10, // cm
};

export class NimbusPostConfigError extends Error {}
export class NimbusPostBookingError extends Error {}

export interface NimbusPostOrderItem {
  name: string;
  sku: string;
  qty: number;
  price: number;
}

export interface NimbusPostPackageDetails {
  packageWeight: number; // gm
  packageLength: number; // cm
  packageBreadth: number; // cm
  packageHeight: number; // cm
}

export interface NimbusPostBookingInput {
  /** Seller order reference → NimbusPost `order_number`. */
  orderNumber: string;
  totalOrderValue: number;
  warehouseId: string;
  shippingName: string;
  shippingPhone: string;
  shippingPincode: string;
  shippingAddressLine1: string;
  shippingAddressLine2?: string;
  shippingCity?: string;
  shippingState?: string;
  shippingEmail?: string;
  items: NimbusPostOrderItem[];
  packageDetails: NimbusPostPackageDetails;
  /**
   * Optional NimbusPost `courier_id` from POST /v2/serviceability (`data.available[].courierId`).
   * Docs: POST /v2/shipments honours a pinned `courier_id`; omit to auto-allocate top-ranked.
   */
  courierId?: string | null;
}

/** The exact JSON body sent to POST /v2/shipments. */
export type NimbusPostRequestBody = Record<string, unknown>;

export interface NimbusPostShipment {
  orderId: string | null;
  awb: string | null;
  courierId: string | null;
  courierCode: string | null;
  courierName: string | null;
  labelURL: string | null;
  trackingURL: string | null;
  trackingShortURL: string | null;
  orderStatus: string | null;
  priceTotal: number | null;
}

export interface NimbusPostSendResult {
  httpStatus: number;
  raw: Record<string, unknown>;
  success: boolean;
}

export interface NimbusPostWarehouse {
  warehouseId: string;
  name: string;
  address?: Record<string, unknown> | null;
  /** Who the courier calls about a pickup. Printed as the return contact on our own labels. */
  contactPerson?: Record<string, unknown> | null;
}

async function parseJsonResponse(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { _rawResponseText: text.slice(0, 1000) };
  }
}

function authHeaders(): Record<string, string> {
  const apiKey = process.env.NIMBUSPOST_API_KEY;
  const apiSecret = process.env.NIMBUSPOST_API_SECRET;
  if (!apiKey || !apiSecret) {
    throw new NimbusPostConfigError(
      'NIMBUSPOST_API_KEY and NIMBUSPOST_API_SECRET must both be set.',
    );
  }
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'x-api-key': apiKey,
    'x-api-secret': apiSecret,
  };
}

/** Strips a +91/91/0 country/trunk prefix and returns a bare 10-digit Indian mobile number. */
export function normalizeIndianPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  const last10 = digits.slice(-10);
  if (last10.length === 10 && /^[6-9]/.test(last10)) return last10;
  return null;
}

/** Best-effort 6-digit pincode extraction from a free-text address. */
export function extractPincode(text: string | null | undefined): string | null {
  if (!text) return null;
  const match = text.match(/\b\d{6}\b/);
  return match ? match[0] : null;
}

/**
 * Builds the exact JSON body POSTed to NimbusPost /v2/shipments. Pure — no network.
 */
export function buildNimbusPostRequestBody(input: NimbusPostBookingInput): NimbusPostRequestBody {
  if (!input.warehouseId) {
    throw new NimbusPostConfigError(
      'No NimbusPost warehouse configured. Select one in Admin → Settings → NimbusPost Warehouse.',
    );
  }

  const phone = normalizeIndianPhone(input.shippingPhone);
  if (!phone) {
    throw new NimbusPostBookingError(
      `Shipping phone "${input.shippingPhone}" is not a valid 10-digit Indian mobile number.`,
    );
  }
  if (!/^\d{6}$/.test(input.shippingPincode)) {
    throw new NimbusPostBookingError(`Pincode "${input.shippingPincode}" is not a valid 6-digit pincode.`);
  }

  const pkg = input.packageDetails;
  if (
    !(pkg.packageWeight > 0) ||
    !(pkg.packageLength > 0) ||
    !(pkg.packageBreadth > 0) ||
    !(pkg.packageHeight > 0)
  ) {
    throw new NimbusPostBookingError('Package weight and dimensions must all be greater than 0.');
  }

  if (!input.items.length) {
    throw new NimbusPostBookingError('At least one order item is required.');
  }

  const shippingAddress: Record<string, unknown> = {
    name: input.shippingName.trim() || 'Customer',
    address: input.shippingAddressLine1.slice(0, 200),
    pincode: Number(input.shippingPincode),
    phone: Number(phone),
    country: 'India',
  };
  if (input.shippingAddressLine2) shippingAddress.address_opt = input.shippingAddressLine2.slice(0, 200);
  if (input.shippingCity) shippingAddress.city = input.shippingCity;
  if (input.shippingState) shippingAddress.state = input.shippingState;
  if (input.shippingEmail) shippingAddress.email = input.shippingEmail;

  const body: NimbusPostRequestBody = {
    order_number: input.orderNumber,
    order_type: 'b2c',
    payment_mode: 'prepaid',
    warehouse_id: input.warehouseId,
    shipping_address: shippingAddress,
    items: input.items.map((item) => ({
      name: item.name.slice(0, 200),
      sku: item.sku.slice(0, 100),
      qty: item.qty,
      price: item.price,
    })),
    package: {
      weight: pkg.packageWeight,
      length: pkg.packageLength,
      width: pkg.packageBreadth,
      height: pkg.packageHeight,
    },
  };

  const courierId = input.courierId?.trim();
  if (courierId) {
    body.courier_id = courierId;
  }

  return body;
}

/**
 * POSTs an already-built body to NimbusPost create+book. Does not throw on API-level
 * failure — callers get `success: false` plus the raw response for logging.
 */
export async function sendNimbusPostShipmentRequest(
  body: NimbusPostRequestBody,
): Promise<NimbusPostSendResult> {
  if (isDevSafeMode()) {
    logDevSafeModeBlock('nimbuspost_booking');
    return {
      httpStatus: 403,
      raw: { success: false, message: new DevSafeModeBlockedError('Courier booking').message },
      success: false,
    };
  }
  const res = await fetch(NIMBUSPOST_SHIPMENTS_URL, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(body),
  });

  const raw = await parseJsonResponse(res);
  const success = (res.status === 200 || res.status === 201) && raw.success === true;

  return { httpStatus: res.status, raw, success };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/** Extracts the normalized shipment summary from a successful create+book response. */
export function parseShipmentFromResponse(raw: Record<string, unknown>): NimbusPostShipment | null {
  const data = asRecord(raw.data);
  if (!data) return null;

  const booking = asRecord(data.booking) ?? data;
  const order = asRecord(data.order);
  const price = asRecord(booking.price);

  const awb = (booking.awb as string) ?? null;
  if (!awb && !order) return null;

  const apiTrackingURL = (booking.tracking_url as string) ?? null;
  const apiTrackingShortURL = (booking.tracking_short_url as string) ?? null;
  const fallbackTrackingURL = awb ? buildNimbusPostTrackingUrl(awb) : null;

  return {
    orderId: ((booking.order_id as string) ?? (order?.order_id as string) ?? null),
    awb,
    courierId: (booking.courier_id as string) ?? null,
    courierCode: (booking.courier_code as string) ?? null,
    courierName: (booking.courier_name as string) ?? null,
    labelURL: (booking.label_url as string) ?? null,
    trackingURL: apiTrackingURL || fallbackTrackingURL,
    trackingShortURL: apiTrackingShortURL,
    orderStatus: (booking.order_status as string) ?? (order?.order_status as string) ?? null,
    priceTotal: typeof price?.total === 'number' ? price.total : null,
  };
}

/** Human-readable failure reason out of a non-success NimbusPost response. */
export function errorMessageFromResponse(result: NimbusPostSendResult): string {
  const err = asRecord(result.raw.error);
  const detail =
    (err?.detail as string) ||
    (err?.title as string) ||
    (result.raw.message as string) ||
    (result.raw._rawResponseText as string);
  if (detail) return detail;
  return `NimbusPost booking failed (HTTP ${result.httpStatus})`;
}

/** Lists warehouses available on the NimbusPost account. */
export async function listNimbusPostWarehouses(): Promise<NimbusPostWarehouse[]> {
  const res = await fetch(NIMBUSPOST_WAREHOUSES_URL, {
    method: 'GET',
    headers: authHeaders(),
  });
  const raw = await parseJsonResponse(res);
  if (!res.ok || raw.success === false) {
    const err = asRecord(raw.error);
    throw new NimbusPostBookingError(
      (err?.detail as string) ||
        (raw.message as string) ||
        `Failed to list NimbusPost warehouses (HTTP ${res.status})`,
    );
  }

  const data = raw.data;
  const rows = Array.isArray(data) ? data : Array.isArray(asRecord(data)?.warehouses) ? (asRecord(data)!.warehouses as unknown[]) : [];

  const results: NimbusPostWarehouse[] = [];
  for (const row of rows) {
    const r = asRecord(row);
    if (!r) continue;
    const warehouseId = String(r.warehouse_id ?? r.warehouseId ?? '');
    if (!warehouseId) continue;
    results.push({
      warehouseId,
      name: String(r.name ?? warehouseId),
      address: asRecord(r.address),
      contactPerson: asRecord(r.contact_person ?? r.contactPerson),
    });
  }
  return results;
}

/** Extracts a 6-digit pincode from a NimbusPost warehouse address object. */
export function pincodeFromWarehouseAddress(address: Record<string, unknown> | null | undefined): string | null {
  if (!address) return null;
  const raw = address.pincode ?? address.pinCode ?? address.pin_code;
  if (raw == null) return null;
  const digits = String(raw).replace(/\D/g, '');
  const six = digits.length >= 6 ? digits.slice(0, 6) : digits;
  return /^\d{6}$/.test(six) ? six : null;
}

export interface NimbusPostRateQuote {
  courierId: string | null;
  courierCode: string | null;
  courierName: string | null;
  courierType: string | null;
  tatDays: number | null;
  /** Total charge in INR (paise / 100). GST-exclusive per NimbusPost docs. */
  totalInr: number;
  shippingChargesInr: number | null;
  codChargesInr: number | null;
}

export interface NimbusPostRatesInput {
  pickupPincode: string;
  deliveryPincode: string;
  paymentMode?: 'prepaid' | 'cod';
  /** Dead weight in grams (serviceability contract — differs from order-create kg). */
  packageWeightGrams: number;
  packageLengthCm: number;
  packageWidthCm: number;
  packageHeightCm: number;
  /** Order value in INR — converted to paise for the API. Required in practice even for prepaid. */
  orderValueInr: number;
}

export interface NimbusPostRatesResult {
  ok: boolean;
  quotes: NimbusPostRateQuote[];
  cheapest: NimbusPostRateQuote | null;
  error?: string;
  raw?: Record<string, unknown>;
}

function paiseToInr(paise: unknown): number | null {
  if (typeof paise !== 'number' || !Number.isFinite(paise)) return null;
  return paise / 100;
}

function quoteFromCourierRow(row: Record<string, unknown>): NimbusPostRateQuote | null {
  const result = asRecord(row.result);
  if (!result) return null;

  const totalPaise =
    (typeof result.totalPaise === 'number' ? result.totalPaise : null) ??
    (typeof asRecord(result.forward)?.totalPaise === 'number'
      ? (asRecord(result.forward)!.totalPaise as number)
      : null);
  const totalInr = paiseToInr(totalPaise);
  if (totalInr == null) return null;

  return {
    courierId: (row.courierId as string) ?? null,
    courierCode: (row.courierCode as string) ?? null,
    courierName: (row.courierName as string) ?? (row.courierDisplayName as string) ?? null,
    courierType: (row.courierType as string) ?? null,
    tatDays: typeof row.tatDays === 'number' ? row.tatDays : null,
    totalInr,
    shippingChargesInr: paiseToInr(result.shippingChargesPaise),
    codChargesInr: paiseToInr(result.codChargesPaise),
  };
}

/**
 * Fetches courier rates + serviceability for a pincode pair via Partner API v2.
 * Returns `{ ok: false }` on failure — does not throw for rate-level errors.
 */
export async function fetchNimbusPostRates(input: NimbusPostRatesInput): Promise<NimbusPostRatesResult> {
  try {
    // authHeaders throws NimbusPostConfigError if keys are missing
    const headers = authHeaders();

    if (!/^\d{6}$/.test(input.pickupPincode) || !/^\d{6}$/.test(input.deliveryPincode)) {
      return { ok: false, quotes: [], cheapest: null, error: 'Pickup and delivery pincodes must be 6 digits.' };
    }
    if (
      !(input.packageWeightGrams > 0) ||
      !(input.packageLengthCm > 0) ||
      !(input.packageWidthCm > 0) ||
      !(input.packageHeightCm > 0)
    ) {
      return { ok: false, quotes: [], cheapest: null, error: 'Package weight and dimensions must be greater than 0.' };
    }

    const orderValuePaise = Math.round(Math.max(0, input.orderValueInr) * 100);
    const body = {
      pickupPincode: input.pickupPincode,
      deliveryPincode: input.deliveryPincode,
      paymentMode: input.paymentMode ?? 'prepaid',
      packages: [
        {
          weight: input.packageWeightGrams,
          length: input.packageLengthCm,
          width: input.packageWidthCm,
          height: input.packageHeightCm,
        },
      ],
      // Docs mark this COD-only; the live API also requires a valid number for prepaid.
      orderValuePaise,
    };

    const res = await fetch(NIMBUSPOST_SERVICEABILITY_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const raw = await parseJsonResponse(res);
    if (!res.ok || raw.success === false) {
      const err = asRecord(raw.error);
      return {
        ok: false,
        quotes: [],
        cheapest: null,
        error:
          (err?.detail as string) ||
          (raw.message as string) ||
          `NimbusPost rates unavailable (HTTP ${res.status})`,
        raw,
      };
    }

    const data = asRecord(raw.data);
    const available = Array.isArray(data?.available) ? (data!.available as unknown[]) : [];
    const quotes: NimbusPostRateQuote[] = [];
    for (const row of available) {
      const r = asRecord(row);
      if (!r) continue;
      const quote = quoteFromCourierRow(r);
      if (quote) quotes.push(quote);
    }
    quotes.sort((a, b) => a.totalInr - b.totalInr);

    return {
      ok: quotes.length > 0,
      quotes,
      cheapest: quotes[0] ?? null,
      error: quotes.length > 0 ? undefined : 'No serviceable couriers for this route.',
      raw,
    };
  } catch (err) {
    return {
      ok: false,
      quotes: [],
      cheapest: null,
      error:
        err instanceof NimbusPostConfigError || err instanceof Error
          ? err.message
          : 'NimbusPost rates request failed',
    };
  }
}

export interface NimbusPostWebhookSubscription {
  id: string;
  name: string;
  url: string;
  events: string[];
  status: string;
  createdAt?: string | null;
  autoPausedAt?: string | null;
}

function subscriptionFromRow(row: Record<string, unknown>): NimbusPostWebhookSubscription | null {
  const id = String(row.id ?? row.subscription_id ?? '');
  if (!id) return null;
  const eventsRaw = row.events;
  const events = Array.isArray(eventsRaw) ? eventsRaw.map(String) : [];
  return {
    id,
    name: String(row.name ?? ''),
    url: String(row.url ?? ''),
    events,
    status: String(row.status ?? 'unknown'),
    createdAt: (row.createdAt as string) ?? (row.created_at as string) ?? null,
    autoPausedAt: (row.autoPausedAt as string) ?? (row.auto_paused_at as string) ?? null,
  };
}

/** Public HTTPS URL NimbusPost should POST tracking events to. */
export function resolveNimbusPostWebhookEndpointUrl(): string {
  const explicit = process.env.NIMBUSPOST_WEBHOOK_URL?.trim();
  if (explicit?.startsWith('https://')) return explicit.replace(/\/$/, '');

  const base = (process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/$/, '');
  if (base.startsWith('https://')) return `${base}/api/webhooks/nimbuspost`;

  // Local NEXTAUTH_URL is usually http://localhost — NimbusPost only accepts public HTTPS.
  return 'https://uveraa.com/api/webhooks/nimbuspost';
}

/** Lists webhook subscriptions on the NimbusPost account. */
export async function listNimbusPostWebhooks(): Promise<NimbusPostWebhookSubscription[]> {
  const res = await fetch(`${NIMBUSPOST_WEBHOOKS_URL}?limit=100`, {
    method: 'GET',
    headers: authHeaders(),
  });
  const raw = await parseJsonResponse(res);
  if (!res.ok || raw.success === false) {
    const err = asRecord(raw.error);
    throw new NimbusPostBookingError(
      (err?.detail as string) ||
        (raw.message as string) ||
        `Failed to list NimbusPost webhooks (HTTP ${res.status})`,
    );
  }

  const data = raw.data;
  const rows = Array.isArray(data)
    ? data
    : Array.isArray(asRecord(data)?.subscriptions)
      ? (asRecord(data)!.subscriptions as unknown[])
      : Array.isArray(asRecord(data)?.items)
        ? (asRecord(data)!.items as unknown[])
        : [];

  const results: NimbusPostWebhookSubscription[] = [];
  for (const row of rows) {
    const r = asRecord(row);
    if (!r) continue;
    const sub = subscriptionFromRow(r);
    if (sub) results.push(sub);
  }
  return results;
}

/**
 * Registers (or reuses) an outbound webhook for tracking → SHIPPED / DELIVERED.
 * Uses NIMBUSPOST_WEBHOOK_SECRET as the HMAC signing secret (must match the receiver).
 */
export async function ensureNimbusPostWebhookSubscription(input?: {
  url?: string;
  name?: string;
  secret?: string;
}): Promise<{
  subscription: NimbusPostWebhookSubscription;
  created: boolean;
  secretReturned: string | null;
}> {
  const url = (input?.url ?? resolveNimbusPostWebhookEndpointUrl()).trim();
  if (!url.startsWith('https://')) {
    throw new NimbusPostConfigError('Webhook URL must be a public https:// endpoint.');
  }

  const secret = (input?.secret ?? process.env.NIMBUSPOST_WEBHOOK_SECRET ?? '').trim();
  if (!secret || secret.length < 16 || secret.length > 128) {
    throw new NimbusPostConfigError(
      'NIMBUSPOST_WEBHOOK_SECRET must be set (16–128 chars) and match the receiver.',
    );
  }

  const existing = await listNimbusPostWebhooks();
  const match = existing.find((s) => s.url.replace(/\/$/, '') === url.replace(/\/$/, ''));
  if (match) {
    // Already registered for this URL — keep it (do not rotate secret unless explicitly updated).
    return { subscription: match, created: false, secretReturned: null };
  }

  const body = {
    name: input?.name?.trim() || 'Uveraa ops tracking',
    url,
    events: [...NIMBUSPOST_TRACKING_EVENTS],
    secret,
  };

  const res = await fetch(NIMBUSPOST_WEBHOOKS_URL, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const raw = await parseJsonResponse(res);
  if (!(res.status === 200 || res.status === 201) || raw.success === false) {
    const err = asRecord(raw.error);
    throw new NimbusPostBookingError(
      (err?.detail as string) ||
        (raw.message as string) ||
        `Failed to register NimbusPost webhook (HTTP ${res.status})`,
    );
  }

  const data = asRecord(raw.data) ?? {};
  const subscription = subscriptionFromRow(data);
  if (!subscription) {
    throw new NimbusPostBookingError('NimbusPost created webhook but returned no subscription id.');
  }

  return {
    subscription,
    created: true,
    secretReturned: typeof data.secret === 'string' ? data.secret : null,
  };
}

/** Asks NimbusPost to POST a signed tracking.updated sample to an existing subscription. */
export async function sendNimbusPostWebhookTest(
  subscriptionId: string,
): Promise<Record<string, unknown>> {
  const res = await fetch(`${NIMBUSPOST_WEBHOOKS_URL}/${encodeURIComponent(subscriptionId)}/test`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({}),
  });
  const raw = await parseJsonResponse(res);
  if (!res.ok || raw.success === false) {
    const err = asRecord(raw.error);
    throw new NimbusPostBookingError(
      (err?.detail as string) ||
        (raw.message as string) ||
        `NimbusPost webhook test failed (HTTP ${res.status})`,
    );
  }
  return raw;
}

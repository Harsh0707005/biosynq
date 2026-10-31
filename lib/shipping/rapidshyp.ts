/**
 * RapidShyp courier booking client.
 * Docs: https://docs.rapidshyp.com/docs/api-overview/
 *
 * Uses the B2C Wrapper API, which does order-create + serviceability + courier
 * assignment + AWB + label/manifest generation in a single call.
 *
 * Building the request body is split from sending it so the ops UI can show a
 * confirmation preview of exactly what will be sent before an admin books it.
 */

import { buildRapidShypTrackingUrl } from '@/lib/shipping/trackingUrl';
import { DevSafeModeBlockedError, isDevSafeMode, logDevSafeModeBlock } from '@/lib/env/devSafeMode';

const RAPIDSHYP_WRAPPER_URL = 'https://api.rapidshyp.com/rapidshyp/apis/v1/wrapper';
const RAPIDSHYP_CREATE_PICKUP_LOCATION_URL = 'https://api.rapidshyp.com/rapidshyp/apis/v1/create/pickup_location';
/**
 * B2C Pincode Serviceability / rates.
 * Docs: https://docs.rapidshyp.com/docs/DocumentationSidebar/Pincode%20Serviceability%20API/%20B2C%20Pincode%20Serviceability
 * Live path is misspelled `serviceabilty_check` (as in their curl examples); the
 * correctly-spelled `serviceability_check` returns 404.
 */
const RAPIDSHYP_SERVICEABILITY_URL = 'https://api.rapidshyp.com/rapidshyp/apis/v1/serviceabilty_check';
const RAPIDSHYP_DEALLOCATE_URL = 'https://api.rapidshyp.com/rapidshyp/apis/v1/de_allocate_shipment';
const RAPIDSHYP_ASSIGN_AWB_URL = 'https://api.rapidshyp.com/rapidshyp/apis/v1/assign_awb';

/**
 * Couriers bill on whichever is greater: actual weight, or the volume the parcel occupies.
 * The Indian courier convention (and RapidShyp's partners') is L x B x H in cm over 5000.
 *
 * This matters a lot here: the rates API takes only a weight and no dimensions, so sending the
 * actual weight quoted a slab the shipment does not qualify for. The default 20x15x10 box is
 * 0.6 kg volumetric against 0.5 kg actual, and on the Indore route that is Rs 34 quoted versus
 * Rs 68 charged — a 2x under-quote on every order.
 */
export const VOLUMETRIC_DIVISOR_CM3_PER_KG = 5000;

/** What the courier actually bills for: the greater of actual and volumetric weight, in kg. */
export function chargeableWeightKg(pkg: {
  packageWeight: number; // gm
  packageLength: number; // cm
  packageBreadth: number; // cm
  packageHeight: number; // cm
}): number {
  const actualKg = pkg.packageWeight / 1000;
  const volumetricKg =
    (pkg.packageLength * pkg.packageBreadth * pkg.packageHeight) / VOLUMETRIC_DIVISOR_CM3_PER_KG;
  const chargeable = Math.max(actualKg, volumetricKg);
  // Keep it to grams; floating point noise here moves a parcel into the wrong slab.
  return Math.round(chargeable * 1000) / 1000;
}

/** Suggested starting values shown (editable) in the ops booking modal — not sent as-is. */
export const SUGGESTED_PACKAGE = {
  packageWeight: 500, // gm
  packageLength: 20, // cm
  packageBreadth: 15, // cm
  packageHeight: 10, // cm
};

export class RapidShypConfigError extends Error {}
export class RapidShypBookingError extends Error {}

export interface RapidShypOrderItem {
  itemName: string;
  sku?: string;
  units: number;
  tax: number;
}

export interface RapidShypPackageDetails {
  packageWeight: number; // gm
  packageLength: number; // cm
  packageBreadth: number; // cm
  packageHeight: number; // cm
}

export interface RapidShypBookingInput {
  /** Our order ID to hand to RapidShyp as their `orderId` (seller order ID). */
  sellerOrderId: string;
  orderDate: string; // YYYY-MM-DD
  totalOrderValue: number;
  /** RapidShyp's `pickup_location_name` — registered once via createRapidShypPickupLocation, stored in Admin → Settings. */
  pickupAddressName: string;
  shippingName: string;
  shippingPhone: string;
  shippingPincode: string;
  shippingAddressLine1: string;
  shippingAddressLine2?: string;
  shippingEmail?: string;
  items: RapidShypOrderItem[];
  /** Entered by the admin in the booking confirmation modal for this specific shipment. */
  packageDetails: RapidShypPackageDetails;
  /**
   * Optional RapidShyp `courier_code` from serviceability (`serviceable_courier_list[].courier_code`).
   * Same pin field documented on Assign AWB; the B2C Wrapper forwards it when assigning.
   * Omit to let RapidShyp apply dashboard courier rules/priority.
   */
  courierCode?: string | null;
}

/** The exact JSON body sent to the RapidShyp wrapper API. */
export type RapidShypRequestBody = Record<string, unknown>;

export interface RapidShypShipment {
  shipmentId: string;
  /** RapidShyp's own courier id for the courier actually assigned. */
  courierCode: string | null;
  awbGenerated: boolean;
  awb: string | null;
  courierName: string | null;
  parentCourierName: string | null;
  labelURL: string | null;
  manifestURL: string | null;
  /** Buyer-facing tracking page — constructed as https://app.rapidshyp.com/t/{AWB}. */
  trackingURL: string | null;
  paymentMethod: string | null;
  collectableAmount: number | null;
}

export interface RapidShypSendResult {
  httpStatus: number;
  /** Raw parsed JSON response body, exactly as RapidShyp returned it — kept for the log. */
  raw: Record<string, unknown>;
  success: boolean;
}

/** Same shape as an API-level failure, so callers show and log it like any other refusal. */
function devBlockedResult(action: string): RapidShypSendResult {
  return {
    httpStatus: 403,
    raw: { status: 'FAILED', remarks: new DevSafeModeBlockedError(action).message },
    success: false,
  };
}

/** Reads a fetch Response body as text first, then tries to parse it as JSON — so a
 * non-JSON body (HTML error page, plain text, truly empty) is still visible for
 * debugging instead of silently collapsing to `{}`. */
async function parseRapidShypResponse(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { _rawResponseText: text.slice(0, 1000) };
  }
}

function splitName(fullName: string): { firstName: string; lastName: string } {
  const trimmed = fullName.trim().replace(/\s+/g, ' ');
  const idx = trimmed.indexOf(' ');
  if (idx === -1) return { firstName: trimmed || 'Customer', lastName: '' };
  return { firstName: trimmed.slice(0, idx), lastName: trimmed.slice(idx + 1) };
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
 * Builds the exact JSON body that will be POSTed to RapidShyp. Pure — does not call the
 * network. Throws RapidShypConfigError/RapidShypBookingError if the input can't produce
 * a valid request (used both to render the ops confirmation preview and before sending).
 */
export function buildRapidShypRequestBody(input: RapidShypBookingInput): RapidShypRequestBody {
  if (!input.pickupAddressName) {
    throw new RapidShypConfigError(
      'No pickup location configured. Add one in Admin → Settings → Pickup Location.',
    );
  }

  const { firstName, lastName } = splitName(input.shippingName);
  const phone = normalizeIndianPhone(input.shippingPhone);
  if (!phone) {
    throw new RapidShypBookingError(`Shipping phone "${input.shippingPhone}" is not a valid 10-digit Indian mobile number.`);
  }

  const pkg = input.packageDetails;
  if (
    !(pkg.packageWeight > 0) ||
    !(pkg.packageLength > 0) ||
    !(pkg.packageBreadth > 0) ||
    !(pkg.packageHeight > 0)
  ) {
    throw new RapidShypBookingError('Package weight and dimensions must all be greater than 0.');
  }

  const body: RapidShypRequestBody = {
    orderId: input.sellerOrderId,
    orderDate: input.orderDate,
    storeName: 'DEFAULT',
    billingIsShipping: true,
    paymentMethod: 'PREPAID',
    totalOrderValue: input.totalOrderValue,
    pickupAddressName: input.pickupAddressName,
    shippingAddress: {
      firstName,
      lastName,
      addressLine1: input.shippingAddressLine1.slice(0, 100),
      addressLine2: input.shippingAddressLine2?.slice(0, 100),
      pinCode: input.shippingPincode,
      email: input.shippingEmail,
      phone,
    },
    orderItems: input.items.map((item) => ({
      itemName: item.itemName.slice(0, 200),
      sku: item.sku,
      units: item.units,
      tax: item.tax,
    })),
    packageDetails: pkg,
  };

  // No courier goes in this body. The B2C Wrapper API has no courier field: it runs order-create,
  // serviceability, courier assignment and AWB in one call and picks from the dashboard's courier
  // rules. Sending `courier_code` here did nothing — twelve production bookings sent four
  // different codes and every one came back Amazon Shipping. The courier is pinned afterwards,
  // by repinRapidShypCourier below.
  void input.courierCode;

  return body;
}

/**
 * POSTs an already-built request body to the RapidShyp wrapper API. Does not throw on an
 * API-level failure (bad address, not serviceable, etc.) — callers get `success: false`
 * plus the raw response so it can be logged. Throws only on config/network problems.
 */
export async function sendRapidShypRequest(body: RapidShypRequestBody): Promise<RapidShypSendResult> {
  if (isDevSafeMode()) {
    logDevSafeModeBlock('rapidshyp_booking');
    return devBlockedResult('Courier booking');
  }
  const apiKey = process.env.RAPIDSHYP_API_KEY;
  if (!apiKey) {
    throw new RapidShypConfigError('RAPIDSHYP_API_KEY is not set.');
  }

  const res = await fetch(RAPIDSHYP_WRAPPER_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'rapidshyp-token': apiKey,
    },
    body: JSON.stringify(body),
  });

  const raw = await parseRapidShypResponse(res);
  const success = res.ok && raw.status === 'SUCCESS';

  return { httpStatus: res.status, raw, success };
}

/** Extracts the normalized shipment summary out of a successful wrapper API response. */
export function parseShipmentFromResponse(raw: Record<string, unknown>): RapidShypShipment | null {
  const rawShipment = Array.isArray(raw.shipment) ? (raw.shipment[0] as Record<string, unknown>) : null;
  if (!rawShipment) return null;
  const awb = (rawShipment.awb as string) ?? null;
  return {
    shipmentId: (rawShipment.shipmentId as string) ?? null,
    courierCode: rawShipment.courierCode != null ? String(rawShipment.courierCode) : null,
    awbGenerated: Boolean(rawShipment.awbGenerated),
    awb,
    courierName: (rawShipment.courierName as string) ?? null,
    parentCourierName: (rawShipment.parentCourierName as string) ?? null,
    labelURL: (rawShipment.labelURL as string) ?? null,
    manifestURL: (rawShipment.manifestURL as string) ?? null,
    trackingURL: awb ? buildRapidShypTrackingUrl(awb) : null,
    paymentMethod: (rawShipment.paymentMethod as string) ?? null,
    collectableAmount: (rawShipment.collectableAmount as number) ?? null,
  };
}

/** Human-readable failure reason out of a non-success wrapper API response. */
export function errorMessageFromResponse(result: RapidShypSendResult): string {
  return (
    (result.raw.remarks as string) ||
    (result.raw.message as string) ||
    (result.raw._rawResponseText as string) ||
    `RapidShyp booking failed (HTTP ${result.httpStatus})`
  );
}

export interface RapidShypPickupLocationInput {
  /** Unique label RapidShyp will identify this location by (address_name). */
  addressName: string;
  contactName: string;
  contactPhone: string;
  /** Docs call this non-mandatory, but RapidShyp's API rejects the request without it. */
  email: string;
  addressLine1: string;
  addressLine2?: string;
  pincode: string;
  gstin?: string;
}

/**
 * Registers a pickup address with RapidShyp (Create Pickup Location API). On success,
 * the response's `pickup_location_name` is what gets sent as `pickupAddressName` on every
 * booking going forward — so this must be called (and succeed) before bookings can work.
 */
export async function createRapidShypPickupLocation(
  input: RapidShypPickupLocationInput,
): Promise<RapidShypSendResult> {
  if (isDevSafeMode()) {
    logDevSafeModeBlock('rapidshyp_pickup_location');
    return devBlockedResult('Creating a courier pickup location');
  }
  const apiKey = process.env.RAPIDSHYP_API_KEY;
  if (!apiKey) {
    throw new RapidShypConfigError('RAPIDSHYP_API_KEY is not set.');
  }

  const phone = normalizeIndianPhone(input.contactPhone);
  if (!phone) {
    throw new RapidShypBookingError(`Contact phone "${input.contactPhone}" is not a valid 10-digit Indian mobile number.`);
  }
  if (!/^\d{6}$/.test(input.pincode)) {
    throw new RapidShypBookingError(`Pincode "${input.pincode}" is not a valid 6-digit pincode.`);
  }
  if (!input.email.trim()) {
    throw new RapidShypBookingError('Email is required — RapidShyp rejects pickup locations without one.');
  }
  if (input.addressName.length > 20) {
    throw new RapidShypBookingError(
      `Location label "${input.addressName}" is ${input.addressName.length} characters — RapidShyp allows a maximum of 20.`,
    );
  }

  const body = {
    address_name: input.addressName,
    contact_name: input.contactName,
    contact_number: phone,
    email: input.email,
    address_line: input.addressLine1.slice(0, 100),
    address_line2: input.addressLine2?.slice(0, 100),
    pincode: input.pincode,
    gstin: input.gstin || undefined,
    // Docs list this as non-mandatory, but RapidShyp's deserializer rejects the request
    // outright ("missing field `dropship_location`") if it's omitted entirely.
    dropship_location: false,
    use_alt_rto_address: false,
  };

  const res = await fetch(RAPIDSHYP_CREATE_PICKUP_LOCATION_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'rapidshyp-token': apiKey,
    },
    body: JSON.stringify(body),
  });

  const raw = await parseRapidShypResponse(res);
  const success = res.ok && String(raw.status).toLowerCase() === 'success';

  return { httpStatus: res.status, raw, success };
}

/** Human-readable failure reason out of a non-success Create Pickup Location response. */
export function pickupLocationErrorFromResponse(result: RapidShypSendResult): string {
  const raw = result.raw;
  const known =
    (raw.remark as string) ||
    (raw.remarks as string) ||
    (raw.message as string) ||
    (raw.error as string) ||
    (raw._rawResponseText as string) ||
    (Array.isArray(raw.errors) ? raw.errors.map(String).join('; ') : undefined) ||
    (raw.errors && typeof raw.errors === 'object' ? JSON.stringify(raw.errors) : undefined);
  if (known) return known;

  // No known field carried the reason — surface the raw body so it's not a dead end.
  const dump = Object.keys(raw).length > 0 ? JSON.stringify(raw) : '(truly empty response body)';
  return `RapidShyp rejected the pickup location (HTTP ${result.httpStatus}): ${dump}`;
}

export interface RapidShypRateQuote {
  courierCode: string | null;
  courierName: string | null;
  parentCourierName: string | null;
  freightMode: string | null;
  /** Total freight in INR (seller shipping charge for this courier). */
  totalFreightInr: number;
  edd: string | null;
}

export interface RapidShypRatesInput {
  pickupPincode: string;
  deliveryPincode: string;
  /** Order value in INR. */
  totalOrderValue: number;
  /** Shipment weight in kilograms (API contract). */
  weightKg: number;
  /** True for COD; bookings in this app are prepaid so callers usually pass false. */
  cod?: boolean;
}

export interface RapidShypRatesResult {
  ok: boolean;
  quotes: RapidShypRateQuote[];
  /** Cheapest quote by totalFreightInr, or null when none. */
  cheapest: RapidShypRateQuote | null;
  error?: string;
  raw?: Record<string, unknown>;
}

/**
 * Fetches courier serviceability + freight rates for a pincode pair.
 * Returns `{ ok: false }` on config/API failure — does not throw for rate-level errors.
 */
export async function fetchRapidShypRates(input: RapidShypRatesInput): Promise<RapidShypRatesResult> {
  const apiKey = process.env.RAPIDSHYP_API_KEY;
  if (!apiKey) {
    return { ok: false, quotes: [], cheapest: null, error: 'RAPIDSHYP_API_KEY is not set.' };
  }
  if (!/^\d{6}$/.test(input.pickupPincode) || !/^\d{6}$/.test(input.deliveryPincode)) {
    return { ok: false, quotes: [], cheapest: null, error: 'Pickup and delivery pincodes must be 6 digits.' };
  }
  if (!(input.weightKg > 0) || !(input.totalOrderValue >= 0)) {
    return { ok: false, quotes: [], cheapest: null, error: 'Weight and order value must be valid numbers.' };
  }

  const body = {
    Pickup_pincode: input.pickupPincode,
    Delivery_pincode: input.deliveryPincode,
    cod: Boolean(input.cod),
    total_order_value: input.totalOrderValue,
    weight: input.weightKg,
  };

  try {
    const res = await fetch(RAPIDSHYP_SERVICEABILITY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'rapidshyp-token': apiKey,
      },
      body: JSON.stringify(body),
    });
    const raw = await parseRapidShypResponse(res);
    const list = Array.isArray(raw.serviceable_courier_list)
      ? (raw.serviceable_courier_list as Record<string, unknown>[])
      : [];

    const quotes: RapidShypRateQuote[] = [];
    for (const row of list) {
      const total = Number(row.total_freight);
      if (!Number.isFinite(total)) continue;
      quotes.push({
        courierCode: (row.courier_code as string) ?? null,
        courierName: (row.courier_name as string) ?? null,
        parentCourierName: (row.parent_courier_name as string) ?? null,
        freightMode: (row.freight_mode as string) ?? null,
        totalFreightInr: total,
        edd: (row.edd as string) ?? null,
      });
    }
    quotes.sort((a, b) => a.totalFreightInr - b.totalFreightInr);

    const statusOk = res.ok && (raw.status === true || String(raw.status).toLowerCase() === 'true');
    if (!statusOk && quotes.length === 0) {
      return {
        ok: false,
        quotes: [],
        cheapest: null,
        error:
          (raw.remark as string) ||
          (raw.remarks as string) ||
          (raw.message as string) ||
          `RapidShyp rates unavailable (HTTP ${res.status})`,
        raw,
      };
    }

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
      error: err instanceof Error ? err.message : 'RapidShyp rates request failed',
    };
  }
}


async function rapidShypPost(url: string, body: unknown): Promise<RapidShypSendResult> {
  const apiKey = process.env.RAPIDSHYP_API_KEY;
  if (!apiKey) throw new RapidShypConfigError('RAPIDSHYP_API_KEY is not set.');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'rapidshyp-token': apiKey },
    body: JSON.stringify(body),
  });
  const raw = await parseRapidShypResponse(res);
  const status = raw.status;
  const success = res.ok && (status === true || String(status).toUpperCase() === 'SUCCESS');
  return { httpStatus: res.status, raw, success };
}

export interface RapidShypRepinResult {
  /** True when the shipment ended up on the courier that was asked for. */
  repinned: boolean;
  /** Set only when the courier could not be changed; the original booking still stands. */
  error?: string;
  /** The shipment as it is now — the re-assigned one when repinned, otherwise unchanged. */
  shipment: RapidShypShipment;
}

/**
 * Moves an already-booked shipment onto a specific courier.
 *
 * The wrapper call has already created the order and taken an AWB from whichever courier the
 * dashboard rules chose, and there is no way to ask for a courier up front. So the AWB is
 * de-allocated and a new one taken on the courier we want. De-allocating returns a *new*
 * shipment id, and assign_awb only works against that new id — using the old one fails with
 * "Awb can not assign with this shipment id".
 *
 * Never throws: a failure here leaves the original, working booking in place, because a
 * shipment on the wrong courier is far better than an order with no AWB at all.
 */
export async function repinRapidShypCourier(
  rapidShypOrderId: string,
  shipment: RapidShypShipment,
  desiredCourierCode: string,
): Promise<RapidShypRepinResult> {
  if (isDevSafeMode()) {
    logDevSafeModeBlock('rapidshyp_repin_courier');
    return { repinned: false, error: new DevSafeModeBlockedError('Changing courier').message, shipment };
  }
  if (!shipment.shipmentId) return { repinned: false, error: 'No shipment id to re-assign.', shipment };
  if (shipment.courierCode && shipment.courierCode === desiredCourierCode) {
    return { repinned: true, shipment };
  }

  try {
    const dealloc = await rapidShypPost(RAPIDSHYP_DEALLOCATE_URL, {
      orderId: rapidShypOrderId,
      shipmentId: shipment.shipmentId,
    });
    if (!dealloc.success) {
      return { repinned: false, error: errorMessageFromResponse(dealloc), shipment };
    }
    // De-allocation issues a fresh shipment id; the old one is dead to assign_awb.
    const newShipmentId = (dealloc.raw.new_shipment_id as string) || shipment.shipmentId;

    const assigned = await rapidShypPost(RAPIDSHYP_ASSIGN_AWB_URL, {
      shipment_id: newShipmentId,
      courier_code: desiredCourierCode,
    });
    if (!assigned.success) {
      // The old AWB is gone and the new one was refused: the shipment is now unallocated and
      // needs an AWB from the dashboard. Say so plainly rather than reporting a clean booking.
      return {
        repinned: false,
        error:
          `Courier change failed after de-allocating (${errorMessageFromResponse(assigned)}). ` +
          `Shipment ${newShipmentId} has no AWB — assign one in the RapidShyp dashboard.`,
        shipment: { ...shipment, shipmentId: newShipmentId, awb: null, awbGenerated: false, trackingURL: null },
      };
    }

    const raw = assigned.raw;
    const awb = (raw.awb as string) ?? null;
    return {
      repinned: true,
      shipment: {
        ...shipment,
        shipmentId: (raw.shipment_id as string) ?? newShipmentId,
        courierCode: raw.courier_code != null ? String(raw.courier_code) : desiredCourierCode,
        courierName: (raw.courier_name as string) ?? shipment.courierName,
        parentCourierName: (raw.parent_courier_name as string) ?? shipment.parentCourierName,
        awb,
        awbGenerated: Boolean(awb),
        trackingURL: awb ? buildRapidShypTrackingUrl(awb) : null,
      },
    };
  } catch (err) {
    return {
      repinned: false,
      error: err instanceof Error ? err.message : 'Courier change failed',
      shipment,
    };
  }
}

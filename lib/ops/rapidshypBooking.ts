import { prisma } from '@/lib/prisma/db';
import { getLatestThyrocareAddress } from '@/lib/ops/thyrocareAddress';
import { parsePaidStackSnapshot } from '@/lib/ops/paidStackSnapshot';
import { getRapidShypShippingCharge } from '@/lib/ops/shippingRates';
import {
  buildRapidShypRequestBody,
  sendRapidShypRequest,
  parseShipmentFromResponse,
  errorMessageFromResponse,
  extractPincode,
  SUGGESTED_PACKAGE,
  RapidShypConfigError,
  RapidShypBookingError,
  type RapidShypOrderItem,
  type RapidShypBookingInput,
  type RapidShypRequestBody,
  type RapidShypPackageDetails,
  type RapidShypShipment,
  repinRapidShypCourier,
} from '@/lib/shipping/rapidshyp';

/**
 * Resolves the delivery pincode for an order, in priority order:
 * 1. order.shippingPincode — captured directly at checkout (or an ops override/correction).
 * 2. A 6-digit number found in the free-text address — fallback for orders placed before
 *    the checkout pincode field existed.
 * 3. The pincode captured on the user's latest Thyrocare home-collection booking
 *    (may not match the kit delivery address — last-resort fallback).
 */
async function resolveShippingPincode(order: {
  shippingPincode: string | null;
  shippingAddress: string | null;
  userId: string;
}): Promise<string | null> {
  if (order.shippingPincode && /^\d{6}$/.test(order.shippingPincode)) {
    return order.shippingPincode;
  }
  const fromAddress = extractPincode(order.shippingAddress);
  if (fromAddress) return fromAddress;

  const thyrocare = await getLatestThyrocareAddress(order.userId);
  return thyrocare?.pincode ?? null;
}

function buildOrderItems(stack: { mandatory: unknown[]; optional: unknown[] } | null): RapidShypOrderItem[] {
  if (!stack) {
    return [{ itemName: 'Uveraa Personalized Supplement Kit', units: 1, tax: 0 }];
  }
  const items = [...stack.mandatory, ...stack.optional] as Array<{ name?: string; skuCode?: string }>;
  if (items.length === 0) {
    return [{ itemName: 'Uveraa Personalized Supplement Kit', units: 1, tax: 0 }];
  }
  return items.map((item) => ({
    itemName: item.name || item.skuCode || 'Supplement',
    sku: item.skuCode,
    units: 1,
    tax: 0,
  }));
}

type ResolvedBooking =
  | { ok: true; input: RapidShypBookingInput; pincode: string; order: NonNullable<Awaited<ReturnType<typeof loadOrderForBooking>>> }
  | { ok: false; error: string };

async function loadOrderForBooking(orderId: string) {
  return prisma.order.findUnique({
    where: { id: orderId },
    include: { user: { select: { id: true, name: true, phoneNumber: true } } },
  });
}

/**
 * Builds the RapidShyp seller `orderId` for a rebook attempt.
 * RapidShyp rejects reusing the same orderId after a cancel, so each rebook gets a unique suffix.
 */
export function buildRebookSellerOrderId(baseId: string, rebookAttempt: number): string {
  const n = Math.max(1, Math.floor(rebookAttempt));
  return `${baseId}-R${n}`;
}

/** Prior shipment snapshot stored on Order.rapidshypShipment (Json). */
export type StoredRapidShypShipment = RapidShypShipment & {
  bookedAt?: string;
  previousShipmentId?: string | null;
  rebookedFrom?: {
    shipmentId: string | null;
    awb: string | null;
    courierName: string | null;
  } | null;
};

/**
 * Rebook is allowed when there is a prior RapidShyp attempt to replace — either a stored
 * shipment (including ones cancelled on RapidShyp's side) or a prior booking error.
 */
export function isEligibleForRapidShypRebook(order: {
  rapidshypShipment: unknown;
  rapidshypBookingError: string | null;
}): { ok: true } | { ok: false; error: string } {
  if (order.rapidshypShipment || order.rapidshypBookingError) {
    return { ok: true };
  }
  return {
    ok: false,
    error: 'No prior RapidShyp booking to rebook. Use “Book with RapidShyp” first.',
  };
}

function asStoredShipment(value: unknown): StoredRapidShypShipment | null {
  if (!value || typeof value !== 'object') return null;
  return value as StoredRapidShypShipment;
}

/** Gathers + resolves everything needed to book an order, without calling RapidShyp. */
async function resolveBookingInput(
  orderId: string,
  packageDetails: RapidShypPackageDetails = SUGGESTED_PACKAGE,
  sellerOrderIdOverride?: string,
  courierCode?: string | null,
): Promise<ResolvedBooking> {
  const order = await loadOrderForBooking(orderId);
  if (!order) return { ok: false, error: `Order ${orderId} not found` };

  const pincode = await resolveShippingPincode(order);
  if (!pincode) {
    return {
      ok: false,
      error:
        'No delivery pincode found (checked shipping address and Thyrocare booking). ' +
        'Add one via the Pincode field in ops before booking.',
    };
  }

  const addressLine1 = order.shippingAddress?.trim();
  if (!addressLine1) {
    return { ok: false, error: 'No shipping address on file for this order — cannot book a courier.' };
  }

  const pickupSettings = await prisma.rapidShypPickupSettings.findUnique({ where: { id: 'singleton' } });
  if (!pickupSettings?.pickupLocationName) {
    return {
      ok: false,
      error: 'No pickup location configured yet — set one in Admin → Settings → Pickup Location.',
    };
  }

  const shippingName = (order.shippingName || order.user.name || '').trim();
  const shippingPhone = (order.shippingPhone || order.user.phoneNumber || '').trim();
  if (!shippingName) {
    return { ok: false, error: 'No shipping name on file for this order — cannot book a courier.' };
  }
  if (!shippingPhone) {
    return { ok: false, error: 'No shipping phone on file for this order — cannot book a courier.' };
  }

  const stack = parsePaidStackSnapshot(order.paidStackSnapshot);
  const addressLine2 = [order.shippingCity, order.shippingState].filter(Boolean).join(', ') || undefined;

  return {
    ok: true,
    pincode,
    order,
    input: {
      sellerOrderId: sellerOrderIdOverride ?? order.uvOrderId ?? order.id,
      orderDate: order.createdAt.toISOString().slice(0, 10),
      totalOrderValue: order.amount,
      pickupAddressName: pickupSettings.pickupLocationName,
      shippingName,
      shippingPhone,
      shippingPincode: pincode,
      shippingAddressLine1: addressLine1,
      shippingAddressLine2: addressLine2,
      items: buildOrderItems(stack),
      packageDetails,
      courierCode: courierCode?.trim() || null,
    },
  };
}

/**
 * Resolves the courier_code to pin on booking.
 * Prefer an explicit admin choice; otherwise default to the cheapest serviceable rate.
 */
export async function resolveRapidShypCourierCode(
  orderId: string,
  packageDetails: RapidShypPackageDetails,
  explicitCourierCode?: string | null,
): Promise<{ courierCode: string | null; error?: string }> {
  const explicit = explicitCourierCode?.trim() || null;
  if (explicit) return { courierCode: explicit };

  const rates = await getRapidShypShippingCharge(orderId, packageDetails);
  if (rates.cheapestId) return { courierCode: rates.cheapestId };
  // Rates unavailable — still allow booking; RapidShyp will apply dashboard rules.
  return { courierCode: null, error: rates.unavailableReason ?? undefined };
}

export interface RapidShypPreview {
  ok: boolean;
  requestBody?: RapidShypRequestBody;
  error?: string;
}

/**
 * Builds (without sending) the exact payload a booking would send, using suggested
 * package values — the ops modal shows these as editable defaults before confirming.
 * When `rebook` is true, uses a unique seller orderId suffix so the preview matches
 * what RapidShyp will receive (required after a cancelled prior shipment).
 */
export async function previewRapidShypBooking(
  orderId: string,
  options: { rebook?: boolean } = {},
): Promise<RapidShypPreview> {
  let sellerOrderIdOverride: string | undefined;
  if (options.rebook) {
    const existing = await prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, uvOrderId: true, rapidshypShipment: true, rapidshypBookingError: true },
    });
    if (!existing) return { ok: false, error: `Order ${orderId} not found` };
    const eligibility = isEligibleForRapidShypRebook(existing);
    if (!eligibility.ok) return { ok: false, error: eligibility.error };

    const priorSuccessCount = await prisma.rapidShypBookingLog.count({
      where: { orderId, success: true },
    });
    const rebookAttempt = Math.max(1, priorSuccessCount);
    sellerOrderIdOverride = buildRebookSellerOrderId(existing.uvOrderId ?? existing.id, rebookAttempt);
  }

  const resolved = await resolveBookingInput(orderId, SUGGESTED_PACKAGE, sellerOrderIdOverride);
  if (!resolved.ok) return { ok: false, error: resolved.error };

  try {
    const requestBody = buildRapidShypRequestBody(resolved.input);
    return { ok: true, requestBody };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not build RapidShyp request';
    return { ok: false, error: message };
  }
}

export interface RapidShypBookingOutcome {
  success: boolean;
  error?: string;
  order: Awaited<ReturnType<typeof prisma.order.update>>;
}

async function logAttempt(params: {
  orderId: string;
  requestBody: RapidShypRequestBody | null;
  responseBody: Record<string, unknown> | null;
  httpStatus: number | null;
  success: boolean;
  errorMessage: string | null;
}) {
  await prisma.rapidShypBookingLog.create({
    data: {
      orderId: params.orderId,
      requestBody: params.requestBody as object | undefined,
      responseBody: params.responseBody as object | undefined,
      httpStatus: params.httpStatus,
      success: params.success,
      errorMessage: params.errorMessage,
    },
  });
}

/**
 * Books a courier shipment for an order via RapidShyp — only called once an admin has
 * confirmed the preview, with the package weight/dimensions they entered in the modal.
 * Every attempt (including ones that fail before reaching RapidShyp, e.g. missing
 * pincode) is written to RapidShypBookingLog. Never throws — failures are stored on the
 * order as `rapidshypBookingError` so ops can see and retry.
 *
 * Optional `courierCode` pins a courier (serviceability `courier_code`). When omitted,
 * defaults to the cheapest serviceable courier for this route/package.
 */
export async function triggerRapidShypBooking(
  orderId: string,
  packageDetails: RapidShypPackageDetails,
  options: { courierCode?: string | null } = {},
): Promise<RapidShypBookingOutcome> {
  const fail = async (message: string, requestBody: RapidShypRequestBody | null = null, responseBody: Record<string, unknown> | null = null, httpStatus: number | null = null) => {
    await logAttempt({ orderId, requestBody, responseBody, httpStatus, success: false, errorMessage: message });
    const updated = await prisma.order.update({
      where: { id: orderId },
      data: { rapidshypBookingError: message },
    });
    return { success: false, error: message, order: updated };
  };

  const { courierCode } = await resolveRapidShypCourierCode(orderId, packageDetails, options.courierCode);

  const resolved = await resolveBookingInput(orderId, packageDetails, undefined, courierCode);
  if (!resolved.ok) return fail(resolved.error);

  let requestBody: RapidShypRequestBody;
  try {
    requestBody = buildRapidShypRequestBody(resolved.input);
  } catch (err) {
    const message =
      err instanceof RapidShypConfigError || err instanceof RapidShypBookingError || err instanceof Error
        ? err.message
        : 'Could not build RapidShyp request';
    return fail(message);
  }

  try {
    const result = await sendRapidShypRequest(requestBody);

    if (!result.success) {
      return fail(errorMessageFromResponse(result), requestBody, result.raw, result.httpStatus);
    }

    await logAttempt({
      orderId,
      requestBody,
      responseBody: result.raw,
      httpStatus: result.httpStatus,
      success: true,
      errorMessage: null,
    });

    let shipment = parseShipmentFromResponse(result.raw);
    const rapidShypOrderId = (result.raw.orderId as string) ?? resolved.input.sellerOrderId;

    // The wrapper takes an AWB from whichever courier the dashboard rules chose, so pinning the
    // courier ops asked for has to happen now, by swapping the AWB. Any failure leaves the
    // original booking standing and is surfaced on the order instead of silently ignored.
    let repinError: string | null = null;
    if (shipment && courierCode) {
      const repin = await repinRapidShypCourier(rapidShypOrderId, shipment, courierCode);
      shipment = repin.shipment;
      if (!repin.repinned) repinError = repin.error ?? 'Could not switch courier.';
    }

    const stored: StoredRapidShypShipment | null = shipment
      ? { ...shipment, bookedAt: new Date().toISOString() }
      : null;
    const updated = await prisma.order.update({
      where: { id: orderId },
      data: {
        shippingPincode: resolved.pincode,
        rapidshypOrderId: rapidShypOrderId,
        rapidshypShipment: stored as unknown as object,
        rapidshypBookingError: repinError,
        trackingNumber: shipment?.awb ?? undefined,
      },
    });
    return { success: true, order: updated };
  } catch (err) {
    const message =
      err instanceof RapidShypConfigError || err instanceof Error ? err.message : 'Unknown RapidShyp booking error';
    console.error('[rapidshyp] booking failed for order', orderId, message);
    return fail(message, requestBody);
  }
}

/**
 * Rebooks a RapidShyp courier for an order after a prior attempt (including when the
 * original RapidShyp shipment was cancelled). Creates a fresh RapidShyp booking with a
 * unique seller orderId so RapidShyp accepts it, updates Order.rapidshypShipment to the
 * new booking (schema mirrors the latest attempt), and links back to the prior shipment
 * via previousShipmentId / rebookedFrom. Prior RapidShypBookingLog rows are left untouched.
 */
export async function triggerRapidShypRebook(
  orderId: string,
  packageDetails: RapidShypPackageDetails,
  options: { courierCode?: string | null } = {},
): Promise<RapidShypBookingOutcome> {
  const fail = async (
    message: string,
    requestBody: RapidShypRequestBody | null = null,
    responseBody: Record<string, unknown> | null = null,
    httpStatus: number | null = null,
  ) => {
    await logAttempt({ orderId, requestBody, responseBody, httpStatus, success: false, errorMessage: message });
    const updated = await prisma.order.update({
      where: { id: orderId },
      data: { rapidshypBookingError: message },
    });
    return { success: false, error: message, order: updated };
  };

  const existing = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, uvOrderId: true, rapidshypShipment: true, rapidshypBookingError: true },
  });
  if (!existing) return fail(`Order ${orderId} not found`);

  const eligibility = isEligibleForRapidShypRebook(existing);
  if (!eligibility.ok) return fail(eligibility.error);

  const priorShipment = asStoredShipment(existing.rapidshypShipment);

  const priorSuccessCount = await prisma.rapidShypBookingLog.count({
    where: { orderId, success: true },
  });
  const rebookAttempt = Math.max(1, priorSuccessCount);
  const baseSellerId = existing.uvOrderId ?? existing.id;
  const sellerOrderId = buildRebookSellerOrderId(baseSellerId, rebookAttempt);

  const { courierCode } = await resolveRapidShypCourierCode(orderId, packageDetails, options.courierCode);

  const resolved = await resolveBookingInput(orderId, packageDetails, sellerOrderId, courierCode);
  if (!resolved.ok) return fail(resolved.error);

  let requestBody: RapidShypRequestBody;
  try {
    requestBody = buildRapidShypRequestBody(resolved.input);
  } catch (err) {
    const message =
      err instanceof RapidShypConfigError || err instanceof RapidShypBookingError || err instanceof Error
        ? err.message
        : 'Could not build RapidShyp request';
    return fail(message);
  }

  try {
    const result = await sendRapidShypRequest(requestBody);

    if (!result.success) {
      return fail(errorMessageFromResponse(result), requestBody, result.raw, result.httpStatus);
    }

    await logAttempt({
      orderId,
      requestBody,
      responseBody: result.raw,
      httpStatus: result.httpStatus,
      success: true,
      errorMessage: null,
    });

    let shipment = parseShipmentFromResponse(result.raw);
    const rebookRapidShypOrderId = (result.raw.orderId as string) ?? sellerOrderId;

    // Same as the first booking: the wrapper picks the courier, so pin it afterwards.
    let repinError: string | null = null;
    if (shipment && courierCode) {
      const repin = await repinRapidShypCourier(rebookRapidShypOrderId, shipment, courierCode);
      shipment = repin.shipment;
      if (!repin.repinned) repinError = repin.error ?? 'Could not switch courier.';
    }

    const stored: StoredRapidShypShipment | null = shipment
      ? {
          ...shipment,
          bookedAt: new Date().toISOString(),
          previousShipmentId: priorShipment?.shipmentId ?? null,
          rebookedFrom: priorShipment
            ? {
                shipmentId: priorShipment.shipmentId ?? null,
                awb: priorShipment.awb ?? null,
                courierName: priorShipment.courierName ?? null,
              }
            : null,
        }
      : null;

    const updated = await prisma.order.update({
      where: { id: orderId },
      data: {
        shippingPincode: resolved.pincode,
        rapidshypOrderId: rebookRapidShypOrderId,
        rapidshypShipment: stored as unknown as object,
        rapidshypBookingError: repinError,
        trackingNumber: shipment?.awb ?? undefined,
      },
    });
    return { success: true, order: updated };
  } catch (err) {
    const message =
      err instanceof RapidShypConfigError || err instanceof Error ? err.message : 'Unknown RapidShyp booking error';
    console.error('[rapidshyp] rebook failed for order', orderId, message);
    return fail(message, requestBody);
  }
}

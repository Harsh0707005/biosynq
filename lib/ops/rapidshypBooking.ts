import { prisma } from '@/lib/prisma/db';
import { getLatestThyrocareAddress } from '@/lib/ops/thyrocareAddress';
import { parsePaidStackSnapshot } from '@/lib/ops/paidStackSnapshot';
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
  | { ok: true; input: RapidShypBookingInput; pincode: string }
  | { ok: false; error: string };

/** Gathers + resolves everything needed to book an order, without calling RapidShyp. */
async function resolveBookingInput(
  orderId: string,
  packageDetails: RapidShypPackageDetails = SUGGESTED_PACKAGE,
): Promise<ResolvedBooking> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { user: { select: { id: true, name: true, phoneNumber: true } } },
  });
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

  const stack = parsePaidStackSnapshot(order.paidStackSnapshot);
  const addressLine2 = [order.shippingCity, order.shippingState].filter(Boolean).join(', ') || undefined;

  return {
    ok: true,
    pincode,
    input: {
      sellerOrderId: order.uvOrderId ?? order.id,
      orderDate: order.createdAt.toISOString().slice(0, 10),
      totalOrderValue: order.amount,
      pickupAddressName: pickupSettings.pickupLocationName,
      shippingName: order.shippingName || order.user.name,
      shippingPhone: order.shippingPhone || order.user.phoneNumber,
      shippingPincode: pincode,
      shippingAddressLine1: addressLine1,
      shippingAddressLine2: addressLine2,
      items: buildOrderItems(stack),
      packageDetails,
    },
  };
}

export interface RapidShypPreview {
  ok: boolean;
  requestBody?: RapidShypRequestBody;
  error?: string;
}

/**
 * Builds (without sending) the exact payload a booking would send, using suggested
 * package values — the ops modal shows these as editable defaults before confirming.
 */
export async function previewRapidShypBooking(orderId: string): Promise<RapidShypPreview> {
  const resolved = await resolveBookingInput(orderId);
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
 */
export async function triggerRapidShypBooking(
  orderId: string,
  packageDetails: RapidShypPackageDetails,
): Promise<RapidShypBookingOutcome> {
  const fail = async (message: string, requestBody: RapidShypRequestBody | null = null, responseBody: Record<string, unknown> | null = null, httpStatus: number | null = null) => {
    await logAttempt({ orderId, requestBody, responseBody, httpStatus, success: false, errorMessage: message });
    const updated = await prisma.order.update({
      where: { id: orderId },
      data: { rapidshypBookingError: message },
    });
    return { success: false, error: message, order: updated };
  };

  const resolved = await resolveBookingInput(orderId, packageDetails);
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

    const shipment = parseShipmentFromResponse(result.raw);
    const updated = await prisma.order.update({
      where: { id: orderId },
      data: {
        shippingPincode: resolved.pincode,
        rapidshypOrderId: (result.raw.orderId as string) ?? orderId,
        rapidshypShipment: shipment as unknown as object,
        rapidshypBookingError: null,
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

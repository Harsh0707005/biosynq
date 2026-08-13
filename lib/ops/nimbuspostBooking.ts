import { prisma } from '@/lib/prisma/db';
import { getLatestThyrocareAddress } from '@/lib/ops/thyrocareAddress';
import { parsePaidStackSnapshot } from '@/lib/ops/paidStackSnapshot';
import { getNimbusPostShippingCharge } from '@/lib/ops/shippingRates';
import {
  buildNimbusPostRequestBody,
  sendNimbusPostShipmentRequest,
  parseShipmentFromResponse,
  errorMessageFromResponse,
  extractPincode,
  SUGGESTED_PACKAGE,
  NimbusPostConfigError,
  NimbusPostBookingError,
  type NimbusPostOrderItem,
  type NimbusPostBookingInput,
  type NimbusPostRequestBody,
  type NimbusPostPackageDetails,
  type NimbusPostShipment,
} from '@/lib/shipping/nimbuspost';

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

function buildOrderItems(
  stack: { mandatory: unknown[]; optional: unknown[] } | null,
  totalOrderValue: number,
): NimbusPostOrderItem[] {
  if (!stack) {
    return [{ name: 'Uveraa Personalized Supplement Kit', sku: 'UVERAA-KIT', qty: 1, price: totalOrderValue }];
  }
  const items = [...stack.mandatory, ...stack.optional] as Array<{ name?: string; skuCode?: string }>;
  if (items.length === 0) {
    return [{ name: 'Uveraa Personalized Supplement Kit', sku: 'UVERAA-KIT', qty: 1, price: totalOrderValue }];
  }

  const n = items.length;
  const base = Math.floor((totalOrderValue / n) * 100) / 100;
  let allocated = 0;
  return items.map((item, i) => {
    const price = i === n - 1 ? Math.round((totalOrderValue - allocated) * 100) / 100 : base;
    allocated += price;
    return {
      name: item.name || item.skuCode || 'Supplement',
      sku: item.skuCode || `SKU-${i + 1}`,
      qty: 1,
      price,
    };
  });
}

type ResolvedBooking =
  | { ok: true; input: NimbusPostBookingInput; pincode: string; order: NonNullable<Awaited<ReturnType<typeof loadOrderForBooking>>> }
  | { ok: false; error: string };

async function loadOrderForBooking(orderId: string) {
  return prisma.order.findUnique({
    where: { id: orderId },
    include: { user: { select: { id: true, name: true, phoneNumber: true } } },
  });
}

export function buildRebookOrderNumber(baseId: string, rebookAttempt: number): string {
  const n = Math.max(1, Math.floor(rebookAttempt));
  return `${baseId}-R${n}`;
}

export type StoredNimbusPostShipment = NimbusPostShipment & {
  bookedAt?: string;
  previousAwb?: string | null;
  rebookedFrom?: {
    orderId: string | null;
    awb: string | null;
    courierName: string | null;
  } | null;
};

export function isEligibleForNimbusPostRebook(order: {
  nimbuspostShipment: unknown;
  nimbuspostBookingError: string | null;
}): { ok: true } | { ok: false; error: string } {
  if (order.nimbuspostShipment || order.nimbuspostBookingError) {
    return { ok: true };
  }
  return {
    ok: false,
    error: 'No prior NimbusPost booking to rebook. Use “Book with NimbusPost” first.',
  };
}

function asStoredShipment(value: unknown): StoredNimbusPostShipment | null {
  if (!value || typeof value !== 'object') return null;
  return value as StoredNimbusPostShipment;
}

async function resolveBookingInput(
  orderId: string,
  packageDetails: NimbusPostPackageDetails = SUGGESTED_PACKAGE,
  orderNumberOverride?: string,
  courierId?: string | null,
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

  const warehouseSettings = await prisma.nimbusPostWarehouseSettings.findUnique({ where: { id: 'singleton' } });
  if (!warehouseSettings?.warehouseId) {
    return {
      ok: false,
      error: 'No NimbusPost warehouse configured yet — select one in Admin → Settings → NimbusPost Warehouse.',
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
      orderNumber: orderNumberOverride ?? order.uvOrderId ?? order.id,
      totalOrderValue: order.amount,
      warehouseId: warehouseSettings.warehouseId,
      shippingName,
      shippingPhone,
      shippingPincode: pincode,
      shippingAddressLine1: addressLine1,
      shippingAddressLine2: addressLine2,
      shippingCity: order.shippingCity ?? undefined,
      shippingState: order.shippingState ?? undefined,
      items: buildOrderItems(stack, order.amount),
      packageDetails,
      courierId: courierId?.trim() || null,
    },
  };
}

/**
 * Resolves the courier_id to pin on booking.
 * Prefer an explicit admin choice; otherwise default to the cheapest serviceable rate.
 */
export async function resolveNimbusPostCourierId(
  orderId: string,
  packageDetails: NimbusPostPackageDetails,
  explicitCourierId?: string | null,
): Promise<{ courierId: string | null; error?: string }> {
  const explicit = explicitCourierId?.trim() || null;
  if (explicit) return { courierId: explicit };

  const rates = await getNimbusPostShippingCharge(orderId, packageDetails);
  if (rates.cheapestId) return { courierId: rates.cheapestId };
  return { courierId: null, error: rates.unavailableReason ?? undefined };
}

export interface NimbusPostPreview {
  ok: boolean;
  requestBody?: NimbusPostRequestBody;
  error?: string;
}

export async function previewNimbusPostBooking(
  orderId: string,
  options: { rebook?: boolean } = {},
): Promise<NimbusPostPreview> {
  let orderNumberOverride: string | undefined;
  if (options.rebook) {
    const existing = await prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, uvOrderId: true, nimbuspostShipment: true, nimbuspostBookingError: true },
    });
    if (!existing) return { ok: false, error: `Order ${orderId} not found` };
    const eligibility = isEligibleForNimbusPostRebook(existing);
    if (!eligibility.ok) return { ok: false, error: eligibility.error };

    const priorSuccessCount = await prisma.nimbusPostBookingLog.count({
      where: { orderId, success: true },
    });
    const rebookAttempt = Math.max(1, priorSuccessCount);
    orderNumberOverride = buildRebookOrderNumber(existing.uvOrderId ?? existing.id, rebookAttempt);
  }

  const resolved = await resolveBookingInput(orderId, SUGGESTED_PACKAGE, orderNumberOverride);
  if (!resolved.ok) return { ok: false, error: resolved.error };

  try {
    const requestBody = buildNimbusPostRequestBody(resolved.input);
    return { ok: true, requestBody };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not build NimbusPost request';
    return { ok: false, error: message };
  }
}

export interface NimbusPostBookingOutcome {
  success: boolean;
  error?: string;
  order: Awaited<ReturnType<typeof prisma.order.update>>;
}

async function logAttempt(params: {
  orderId: string;
  requestBody: NimbusPostRequestBody | null;
  responseBody: Record<string, unknown> | null;
  httpStatus: number | null;
  success: boolean;
  errorMessage: string | null;
}) {
  await prisma.nimbusPostBookingLog.create({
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

export async function triggerNimbusPostBooking(
  orderId: string,
  packageDetails: NimbusPostPackageDetails,
  options: { courierId?: string | null } = {},
): Promise<NimbusPostBookingOutcome> {
  const fail = async (
    message: string,
    requestBody: NimbusPostRequestBody | null = null,
    responseBody: Record<string, unknown> | null = null,
    httpStatus: number | null = null,
  ) => {
    await logAttempt({ orderId, requestBody, responseBody, httpStatus, success: false, errorMessage: message });
    const updated = await prisma.order.update({
      where: { id: orderId },
      data: { nimbuspostBookingError: message },
    });
    return { success: false, error: message, order: updated };
  };

  const { courierId } = await resolveNimbusPostCourierId(orderId, packageDetails, options.courierId);

  const resolved = await resolveBookingInput(orderId, packageDetails, undefined, courierId);
  if (!resolved.ok) return fail(resolved.error);

  let requestBody: NimbusPostRequestBody;
  try {
    requestBody = buildNimbusPostRequestBody(resolved.input);
  } catch (err) {
    const message =
      err instanceof NimbusPostConfigError || err instanceof NimbusPostBookingError || err instanceof Error
        ? err.message
        : 'Could not build NimbusPost request';
    return fail(message);
  }

  try {
    const result = await sendNimbusPostShipmentRequest(requestBody);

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
    const stored: StoredNimbusPostShipment | null = shipment
      ? { ...shipment, bookedAt: new Date().toISOString() }
      : null;
    const updated = await prisma.order.update({
      where: { id: orderId },
      data: {
        shippingPincode: resolved.pincode,
        nimbuspostOrderId: shipment?.orderId ?? undefined,
        nimbuspostShipment: stored as unknown as object,
        nimbuspostBookingError: null,
        trackingNumber: shipment?.awb ?? undefined,
      },
    });
    return { success: true, order: updated };
  } catch (err) {
    const message =
      err instanceof NimbusPostConfigError || err instanceof Error ? err.message : 'Unknown NimbusPost booking error';
    console.error('[nimbuspost] booking failed for order', orderId, message);
    return fail(message, requestBody);
  }
}

export async function triggerNimbusPostRebook(
  orderId: string,
  packageDetails: NimbusPostPackageDetails,
  options: { courierId?: string | null } = {},
): Promise<NimbusPostBookingOutcome> {
  const fail = async (
    message: string,
    requestBody: NimbusPostRequestBody | null = null,
    responseBody: Record<string, unknown> | null = null,
    httpStatus: number | null = null,
  ) => {
    await logAttempt({ orderId, requestBody, responseBody, httpStatus, success: false, errorMessage: message });
    const updated = await prisma.order.update({
      where: { id: orderId },
      data: { nimbuspostBookingError: message },
    });
    return { success: false, error: message, order: updated };
  };

  const existing = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, uvOrderId: true, nimbuspostShipment: true, nimbuspostBookingError: true },
  });
  if (!existing) return fail(`Order ${orderId} not found`);

  const eligibility = isEligibleForNimbusPostRebook(existing);
  if (!eligibility.ok) return fail(eligibility.error);

  const priorShipment = asStoredShipment(existing.nimbuspostShipment);

  const priorSuccessCount = await prisma.nimbusPostBookingLog.count({
    where: { orderId, success: true },
  });
  const rebookAttempt = Math.max(1, priorSuccessCount);
  const baseSellerId = existing.uvOrderId ?? existing.id;
  const orderNumber = buildRebookOrderNumber(baseSellerId, rebookAttempt);

  const { courierId } = await resolveNimbusPostCourierId(orderId, packageDetails, options.courierId);

  const resolved = await resolveBookingInput(orderId, packageDetails, orderNumber, courierId);
  if (!resolved.ok) return fail(resolved.error);

  let requestBody: NimbusPostRequestBody;
  try {
    requestBody = buildNimbusPostRequestBody(resolved.input);
  } catch (err) {
    const message =
      err instanceof NimbusPostConfigError || err instanceof NimbusPostBookingError || err instanceof Error
        ? err.message
        : 'Could not build NimbusPost request';
    return fail(message);
  }

  try {
    const result = await sendNimbusPostShipmentRequest(requestBody);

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
    const stored: StoredNimbusPostShipment | null = shipment
      ? {
          ...shipment,
          bookedAt: new Date().toISOString(),
          previousAwb: priorShipment?.awb ?? null,
          rebookedFrom: priorShipment
            ? {
                orderId: priorShipment.orderId ?? null,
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
        nimbuspostOrderId: shipment?.orderId ?? orderNumber,
        nimbuspostShipment: stored as unknown as object,
        nimbuspostBookingError: null,
        trackingNumber: shipment?.awb ?? undefined,
      },
    });
    return { success: true, order: updated };
  } catch (err) {
    const message =
      err instanceof NimbusPostConfigError || err instanceof Error ? err.message : 'Unknown NimbusPost booking error';
    console.error('[nimbuspost] rebook failed for order', orderId, message);
    return fail(message, requestBody);
  }
}

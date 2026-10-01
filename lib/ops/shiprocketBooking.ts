/**
 * Booking a Shiprocket shipment for an order, from the ops panel.
 *
 * Deliberately the same shape as rapidshypBooking.ts and nimbuspostBooking.ts: resolve the
 * order, build the request, send it, log every attempt, then write the result onto the order.
 * Ops can pick any of the three per order, so they have to behave the same way when they fail.
 */
import { prisma } from '@/lib/prisma/db';
import { getLatestThyrocareAddress } from '@/lib/ops/thyrocareAddress';
import { parsePaidStackSnapshot } from '@/lib/ops/paidStackSnapshot';
import { getShiprocketShippingCharge } from '@/lib/ops/shippingRates';
import {
    buildShiprocketRequestBody,
    sendShiprocketBooking,
    parseShipmentFromResponse,
    errorMessageFromResponse,
    extractPincode,
    SUGGESTED_PACKAGE,
    ShiprocketConfigError,
    ShiprocketBookingError,
    type ShiprocketOrderItem,
    type ShiprocketBookingInput,
    type ShiprocketRequestBody,
    type ShiprocketPackageDetails,
    type ShiprocketShipment,
} from '@/lib/shipping/shiprocket';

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

/** Shiprocket wants a price per line, and the line prices must add up to what was paid. */
function buildOrderItems(
    stack: { mandatory: unknown[]; optional: unknown[] } | null,
    totalOrderValue: number,
): ShiprocketOrderItem[] {
    const fallback: ShiprocketOrderItem[] = [
        {
            itemName: 'Uveraa Personalized Supplement Kit',
            sku: 'UVERAA-KIT',
            units: 1,
            sellingPrice: totalOrderValue,
        },
    ];
    if (!stack) return fallback;

    const items = [...stack.mandatory, ...stack.optional] as Array<{ name?: string; skuCode?: string }>;
    if (items.length === 0) return fallback;

    const n = items.length;
    const base = Math.floor((totalOrderValue / n) * 100) / 100;
    let allocated = 0;
    return items.map((item, i) => {
        // The last line absorbs the rounding remainder so the total still matches.
        const sellingPrice = i === n - 1 ? Math.round((totalOrderValue - allocated) * 100) / 100 : base;
        allocated += sellingPrice;
        return {
            itemName: item.name || item.skuCode || 'Supplement',
            sku: item.skuCode || `SKU-${i + 1}`,
            units: 1,
            sellingPrice,
        };
    });
}

async function loadOrderForBooking(orderId: string) {
    return prisma.order.findUnique({
        where: { id: orderId },
        include: { user: { select: { id: true, name: true, phoneNumber: true, email: true } } },
    });
}

type ResolvedBooking =
    | {
          ok: true;
          input: ShiprocketBookingInput;
          pincode: string;
          order: NonNullable<Awaited<ReturnType<typeof loadOrderForBooking>>>;
      }
    | { ok: false; error: string };

/** Shiprocket rejects a second order with the same `order_id`, so a rebook needs a new one. */
export function buildRebookOrderId(baseId: string, rebookAttempt: number): string {
    const n = Math.max(1, Math.floor(rebookAttempt));
    return `${baseId}-R${n}`;
}

export type StoredShiprocketShipment = ShiprocketShipment & {
    bookedAt?: string;
    previousAwb?: string | null;
    rebookedFrom?: {
        orderId: string | null;
        awb: string | null;
        courierName: string | null;
    } | null;
};

export function isEligibleForShiprocketRebook(order: {
    shiprocketShipment: unknown;
    shiprocketBookingError: string | null;
}): { ok: true } | { ok: false; error: string } {
    if (order.shiprocketShipment || order.shiprocketBookingError) {
        return { ok: true };
    }
    return {
        ok: false,
        error: 'No prior Shiprocket booking to rebook. Use “Book with Shiprocket” first.',
    };
}

function asStoredShipment(value: unknown): StoredShiprocketShipment | null {
    if (!value || typeof value !== 'object') return null;
    return value as StoredShiprocketShipment;
}

/** Shiprocket's documented order date format. */
function formatOrderDate(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function resolveBookingInput(
    orderId: string,
    packageDetails: ShiprocketPackageDetails = SUGGESTED_PACKAGE,
    orderIdOverride?: string,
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

    const settings = await prisma.shiprocketPickupSettings.findUnique({ where: { id: 'singleton' } });
    if (!settings?.pickupLocationName) {
        return {
            ok: false,
            error:
                'No Shiprocket pickup location selected — choose one in Admin → Settings → Shiprocket Pickup Location.',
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
            sellerOrderId: orderIdOverride ?? order.uvOrderId ?? order.id,
            orderDate: formatOrderDate(order.createdAt),
            pickupLocation: settings.pickupLocationName,
            totalOrderValue: order.amount,
            shippingName,
            shippingPhone,
            shippingPincode: pincode,
            shippingAddressLine1: addressLine1,
            shippingAddressLine2: addressLine2,
            shippingCity: order.shippingCity ?? undefined,
            shippingState: order.shippingState ?? undefined,
            shippingEmail: order.user.email ?? undefined,
            items: buildOrderItems(stack, order.amount),
            packageDetails,
            courierId: courierId?.trim() || null,
        },
    };
}

/**
 * Which courier to pin. An explicit choice from the panel wins; otherwise the cheapest
 * serviceable rate. A rate lookup that fails is not fatal: booking without a courier lets
 * Shiprocket's own rules decide, which is better than refusing to ship.
 */
export async function resolveShiprocketCourierId(
    orderId: string,
    packageDetails: ShiprocketPackageDetails,
    explicitCourierId?: string | null,
): Promise<{ courierId: string | null; error?: string }> {
    const explicit = explicitCourierId?.trim() || null;
    if (explicit) return { courierId: explicit };

    const rates = await getShiprocketShippingCharge(orderId, packageDetails);
    if (rates.cheapestId) return { courierId: rates.cheapestId };
    return { courierId: null, error: rates.unavailableReason ?? undefined };
}

export interface ShiprocketPreview {
    ok: boolean;
    requestBody?: ShiprocketRequestBody;
    error?: string;
}

export async function previewShiprocketBooking(
    orderId: string,
    options: { rebook?: boolean } = {},
): Promise<ShiprocketPreview> {
    let orderIdOverride: string | undefined;
    if (options.rebook) {
        const existing = await prisma.order.findUnique({
            where: { id: orderId },
            select: { id: true, uvOrderId: true, shiprocketShipment: true, shiprocketBookingError: true },
        });
        if (!existing) return { ok: false, error: `Order ${orderId} not found` };
        const eligibility = isEligibleForShiprocketRebook(existing);
        if (!eligibility.ok) return { ok: false, error: eligibility.error };

        const priorSuccessCount = await prisma.shiprocketBookingLog.count({
            where: { orderId, success: true },
        });
        const rebookAttempt = Math.max(1, priorSuccessCount);
        orderIdOverride = buildRebookOrderId(existing.uvOrderId ?? existing.id, rebookAttempt);
    }

    const resolved = await resolveBookingInput(orderId, SUGGESTED_PACKAGE, orderIdOverride);
    if (!resolved.ok) return { ok: false, error: resolved.error };

    try {
        return { ok: true, requestBody: buildShiprocketRequestBody(resolved.input) };
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Could not build Shiprocket request';
        return { ok: false, error: message };
    }
}

export interface ShiprocketBookingOutcome {
    success: boolean;
    error?: string;
    order: Awaited<ReturnType<typeof prisma.order.update>>;
}

async function logAttempt(params: {
    orderId: string;
    requestBody: ShiprocketRequestBody | null;
    responseBody: Record<string, unknown> | null;
    httpStatus: number | null;
    success: boolean;
    errorMessage: string | null;
}) {
    await prisma.shiprocketBookingLog.create({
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

async function book(
    orderId: string,
    packageDetails: ShiprocketPackageDetails,
    options: { courierId?: string | null; orderIdOverride?: string; previous?: StoredShiprocketShipment | null },
): Promise<ShiprocketBookingOutcome> {
    const fail = async (
        message: string,
        requestBody: ShiprocketRequestBody | null = null,
        responseBody: Record<string, unknown> | null = null,
        httpStatus: number | null = null,
    ) => {
        await logAttempt({ orderId, requestBody, responseBody, httpStatus, success: false, errorMessage: message });
        const updated = await prisma.order.update({
            where: { id: orderId },
            data: { shiprocketBookingError: message },
        });
        return { success: false, error: message, order: updated };
    };

    const { courierId } = await resolveShiprocketCourierId(orderId, packageDetails, options.courierId);

    const resolved = await resolveBookingInput(orderId, packageDetails, options.orderIdOverride, courierId);
    if (!resolved.ok) return fail(resolved.error);

    let requestBody: ShiprocketRequestBody;
    try {
        requestBody = buildShiprocketRequestBody(resolved.input);
    } catch (err) {
        const message =
            err instanceof ShiprocketConfigError || err instanceof ShiprocketBookingError || err instanceof Error
                ? err.message
                : 'Could not build Shiprocket request';
        return fail(message);
    }

    try {
        const result = await sendShiprocketBooking(requestBody, { courierId });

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
        const previous = options.previous;
        const stored: StoredShiprocketShipment | null = shipment
            ? {
                  ...shipment,
                  bookedAt: new Date().toISOString(),
                  ...(previous
                      ? {
                            previousAwb: previous.awb ?? null,
                            rebookedFrom: {
                                orderId: previous.orderId ?? null,
                                awb: previous.awb ?? null,
                                courierName: previous.courierName ?? null,
                            },
                        }
                      : {}),
              }
            : null;

        const updated = await prisma.order.update({
            where: { id: orderId },
            data: {
                shippingPincode: resolved.pincode,
                shiprocketOrderId: shipment?.orderId ?? undefined,
                shiprocketShipment: stored as unknown as object,
                shiprocketBookingError: null,
                trackingNumber: shipment?.awb || undefined,
            },
        });
        return { success: true, order: updated };
    } catch (err) {
        const message =
            err instanceof ShiprocketConfigError || err instanceof Error
                ? err.message
                : 'Unknown Shiprocket booking error';
        console.error('[shiprocket] booking failed for order', orderId, message);
        return fail(message, requestBody);
    }
}

export async function triggerShiprocketBooking(
    orderId: string,
    packageDetails: ShiprocketPackageDetails,
    options: { courierId?: string | null } = {},
): Promise<ShiprocketBookingOutcome> {
    return book(orderId, packageDetails, { courierId: options.courierId });
}

async function failRebook(orderId: string, message: string): Promise<ShiprocketBookingOutcome> {
    await logAttempt({
        orderId,
        requestBody: null,
        responseBody: null,
        httpStatus: null,
        success: false,
        errorMessage: message,
    });
    const updated = await prisma.order.update({
        where: { id: orderId },
        data: { shiprocketBookingError: message },
    });
    return { success: false, error: message, order: updated };
}

export async function triggerShiprocketRebook(
    orderId: string,
    packageDetails: ShiprocketPackageDetails,
    options: { courierId?: string | null } = {},
): Promise<ShiprocketBookingOutcome> {
    const existing = await prisma.order.findUnique({
        where: { id: orderId },
        select: { id: true, uvOrderId: true, shiprocketShipment: true, shiprocketBookingError: true },
    });
    // Both failures below go through the same path as any other booking failure: logged
    // against the order and surfaced as shiprocketBookingError.
    if (!existing) {
        return failRebook(orderId, `Order ${orderId} not found`);
    }

    const eligibility = isEligibleForShiprocketRebook(existing);
    if (!eligibility.ok) {
        return failRebook(orderId, eligibility.error);
    }

    const priorSuccessCount = await prisma.shiprocketBookingLog.count({ where: { orderId, success: true } });
    const rebookAttempt = Math.max(1, priorSuccessCount);

    return book(orderId, packageDetails, {
        courierId: options.courierId,
        orderIdOverride: buildRebookOrderId(existing.uvOrderId ?? existing.id, rebookAttempt),
        previous: asStoredShipment(existing.shiprocketShipment),
    });
}

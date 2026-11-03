/**
 * Confirming the first kit, now that the ₹2,000 package already paid for it.
 *
 * Before the package flow, a released plan meant "review and pay". The package payment covers
 * the first month's supplements, so what is still missing at that point is not money: it is the
 * person saying yes to what the doctor chose, and telling us where to send it. That is what
 * this records, against the order they already paid.
 */
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { buildPaidStackFromIpd } from '@/lib/ops/paidStackSnapshot';
import { ensureUvPatientId } from '@/lib/patient/allocateUvPatientId';
import { getLatestThyrocareAddress } from '@/lib/ops/thyrocareAddress';
import { notifyAdminsOrderEnteredOps } from '@/lib/ops/notifyAdminsOrderEnteredOps';
import { notifyAdminsKitConfirmed } from '@/lib/whatsapp/journey/adminMessages';
import { sendKitConfirmedReceipt } from '@/lib/whatsapp/journey/kitConfirmationMessages';

/** Statuses that mean an order was actually paid for, matching the rest of the app. */
const UNPAID_ORDER_STATUSES = ['pending', 'failed', 'created', 'expired'];

export interface KitConfirmationState {
    /** The person has paid for a package and the doctor has released a plan, but not confirmed. */
    required: boolean;
    /** The paid package order the confirmation is recorded against. */
    orderId: string | null;
    confirmedAt: string | null;
    /** Where it is going, once they have told us. */
    shippingAddress: string | null;
}

type Snapshot = {
    checkoutKind?: unknown;
    mandatory?: unknown;
    confirmedAt?: unknown;
};

function readSnapshot(value: unknown): Snapshot | null {
    if (!value || typeof value !== 'object') return null;
    return value as Snapshot;
}

/** The package order from the /plan checkout: the one the first kit is billed to. */
export async function findPackageOrder(userId: string) {
    const orders = await prisma.order.findMany({
        where: { userId, status: { notIn: UNPAID_ORDER_STATUSES } },
        orderBy: { createdAt: 'desc' },
        select: {
            id: true,
            paidStackSnapshot: true,
            shippingAddress: true,
            shippingName: true,
            createdAt: true,
        },
    });

    return (
        orders.find((order) => {
            const snapshot = readSnapshot(order.paidStackSnapshot);
            return snapshot?.checkoutKind === 'flat_package';
        }) ?? null
    );
}

export async function getKitConfirmationState(userId: string): Promise<KitConfirmationState> {
    const order = await findPackageOrder(userId);
    if (!order) {
        return { required: false, orderId: null, confirmedAt: null, shippingAddress: null };
    }

    const snapshot = readSnapshot(order.paidStackSnapshot);
    const confirmedAt = typeof snapshot?.confirmedAt === 'string' ? snapshot.confirmedAt : null;

    // Nothing to confirm until a doctor has released a plan to them.
    const released = await prisma.iPD.findFirst({
        where: { userId, state: { in: ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW'] } },
        select: { id: true },
    });

    return {
        required: Boolean(released) && !confirmedAt,
        orderId: order.id,
        confirmedAt,
        shippingAddress: order.shippingAddress,
    };
}

export interface DeliveryDetails {
    name: string;
    phone: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
}

/**
 * Where this person's kit would go if they changed nothing: the address they gave on the plan page,
 * else the one from their latest blood collection booking. This is what the dashboard pre-fills and
 * what the WhatsApp message quotes, so both always show the same thing.
 */
export async function getSavedDeliveryDetails(userId: string): Promise<DeliveryDetails | null> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
            name: true,
            phoneNumber: true,
            whatsappNumber: true,
            addressLine: true,
            addressCity: true,
            addressState: true,
            addressPincode: true,
        },
    });
    if (!user) return null;

    const lab = user.addressLine?.trim() ? null : await getLatestThyrocareAddress(userId);
    const address = user.addressLine?.trim() || lab?.mainAddress || lab?.fullAddress || '';
    return {
        name: user.name?.trim() ?? '',
        phone: (user.phoneNumber || user.whatsappNumber || '').trim(),
        address: address.trim(),
        city: (user.addressLine?.trim() ? user.addressCity : lab?.city)?.trim() ?? '',
        state: (user.addressLine?.trim() ? user.addressState : lab?.state)?.trim() ?? '',
        pincode: (user.addressLine?.trim() ? user.addressPincode : lab?.pincode)?.trim() ?? '',
    };
}

export type ConfirmKitResult =
    | { ok: true; orderId: string; alreadyConfirmed: boolean }
    | { ok: false; status: number; error: string };

/**
 * Records "yes, this is what the doctor chose, send it here" against the order they already paid.
 * Used by the dashboard form and by the Approve button on the WhatsApp message.
 */
export async function confirmKitForUser(
    userId: string,
    details: DeliveryDetails,
    selectedOptionalSkuCodes: string[] = [],
): Promise<ConfirmKitResult> {
    const state = await getKitConfirmationState(userId);
    if (!state.orderId) {
        return {
            ok: false,
            status: 404,
            error: 'We cannot find your package payment. Contact support and we will sort it out.',
        };
    }
    // Confirming twice is a double tap, not an error worth showing.
    if (state.confirmedAt) return { ok: true, orderId: state.orderId, alreadyConfirmed: true };

    const { name, phone, address, city, state: stateName, pincode } = details;
    if (!name || !phone || !address || !pincode) {
        return { ok: false, status: 400, error: 'Name, phone, address and pincode are all needed before we can ship.' };
    }
    if (!/^\d{6}$/.test(pincode)) return { ok: false, status: 400, error: 'Pincode must be 6 digits.' };

    // The stack the doctor released, snapshotted now so a later edit cannot change what this
    // person agreed to.
    const stack = await buildPaidStackFromIpd(userId, selectedOptionalSkuCodes);
    if (!stack) {
        return { ok: false, status: 409, error: 'Your plan is not ready yet. Give it a moment and refresh.' };
    }

    const order = await findPackageOrder(userId);
    const existing = (order?.paidStackSnapshot ?? {}) as Record<string, unknown>;
    const snapshot = {
        // Keep what the package payment recorded, so the order still explains itself.
        ...existing,
        ...stack,
        confirmedAt: new Date().toISOString(),
    };

    await ensureUvPatientId(userId);

    const updated = await prisma.order.update({
        where: { id: state.orderId },
        data: {
            paidStackSnapshot: snapshot as unknown as Prisma.InputJsonValue,
            shippingName: name,
            shippingPhone: phone,
            shippingAddress: address,
            shippingCity: city || null,
            shippingState: stateName || null,
            shippingPincode: pincode,
        },
        select: { id: true, uvOrderId: true, amount: true, currency: true },
    });

    // Ops only sees an address now, so this is the point the order is really actionable.
    void notifyAdminsOrderEnteredOps({
        userId,
        orderId: updated.id,
        uvOrderId: updated.uvOrderId,
        amount: updated.amount,
        currency: updated.currency,
    });

    // "Kit confirmed, pack it" to ops, and an acknowledgement to the person who just approved.
    void notifyAdminsKitConfirmed({
        userId,
        patientName: name,
        patientPhone: phone,
        uvOrderId: updated.uvOrderId,
    });
    void sendKitConfirmedReceipt({ userId, uvOrderId: updated.uvOrderId });

    return { ok: true, orderId: updated.id, alreadyConfirmed: false };
}

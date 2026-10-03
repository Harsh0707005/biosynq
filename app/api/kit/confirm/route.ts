import { NextRequest, NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { buildPaidStackFromIpd } from '@/lib/ops/paidStackSnapshot';
import { ensureUvPatientId } from '@/lib/patient/allocateUvPatientId';
import { findPackageOrder, getKitConfirmationState } from '@/lib/plan/kitConfirmation';
import { notifyAdminsOrderEnteredOps } from '@/lib/ops/notifyAdminsOrderEnteredOps';

/**
 * The person has seen what the doctor chose and said yes, and told us where to send it.
 *
 * No money changes hands here: the ₹2,000 package already covered this kit. What this does is
 * put the approved stack and the delivery address onto the order they already paid, which is
 * what ops needs to pack and ship it.
 */
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const state = await getKitConfirmationState(session.userId);
        if (!state.orderId) {
            return NextResponse.json(
                { error: 'We cannot find your package payment. Contact support and we will sort it out.' },
                { status: 404 },
            );
        }
        if (state.confirmedAt) {
            // Confirming twice is a double tap, not an error worth showing.
            return NextResponse.json({ success: true, alreadyConfirmed: true, orderId: state.orderId });
        }

        const body = await req.json().catch(() => ({}));
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
        const address = typeof body.address === 'string' ? body.address.trim() : '';
        const city = typeof body.city === 'string' ? body.city.trim() : '';
        const stateName = typeof body.state === 'string' ? body.state.trim() : '';
        const pincode = typeof body.pincode === 'string' ? body.pincode.trim() : '';
        const includeDeliveryBox = body.includeDeliveryBox !== false;
        const selectedOptionalSkuCodes = Array.isArray(body.selectedOptionalSkuCodes)
            ? body.selectedOptionalSkuCodes.filter((c: unknown): c is string => typeof c === 'string')
            : [];

        if (!name || !phone || !address || !pincode) {
            return NextResponse.json(
                { error: 'Name, phone, address and pincode are all needed before we can ship.' },
                { status: 400 },
            );
        }
        if (!/^\d{6}$/.test(pincode)) {
            return NextResponse.json({ error: 'Pincode must be 6 digits.' }, { status: 400 });
        }

        // The stack the doctor released, snapshotted now so a later edit cannot change what
        // this person agreed to.
        const stack = await buildPaidStackFromIpd(session.userId, selectedOptionalSkuCodes);
        if (!stack) {
            return NextResponse.json(
                { error: 'Your plan is not ready yet. Give it a moment and refresh.' },
                { status: 409 },
            );
        }

        const order = await findPackageOrder(session.userId);
        const existing = (order?.paidStackSnapshot ?? {}) as Record<string, unknown>;

        const snapshot = {
            // Keep what the package payment recorded, so the order still explains itself.
            ...existing,
            ...stack,
            confirmedAt: new Date().toISOString(),
        };

        await ensureUvPatientId(session.userId);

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
                includeDeliveryBox,
            },
            select: { id: true, uvOrderId: true, amount: true, currency: true },
        });

        // Ops only sees an address now, so this is the point the order is really actionable.
        void notifyAdminsOrderEnteredOps({
            userId: session.userId,
            orderId: updated.id,
            uvOrderId: updated.uvOrderId,
            amount: updated.amount,
            currency: updated.currency,
        });

        return NextResponse.json({ success: true, orderId: updated.id });
    } catch (error) {
        console.error('[kit/confirm]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

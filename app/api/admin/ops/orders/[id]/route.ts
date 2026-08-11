import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import { notifyUserOrderStatusEmail, isForwardOrderTransition } from '@/lib/email/orderLifecycleEmails';
import { sendUserOrderShipped, sendUserOrderDelivered } from '@/lib/whatsapp/journey/phase3Messages';

// Valid forward transitions per the ops lifecycle
const TRANSITIONS: Record<string, string[]> = {
    NEW:              ['IN_PROCESSING'],
    IN_PROCESSING:    ['READY_FOR_PICKUP', 'NEW'],
    READY_FOR_PICKUP: ['SHIPPED', 'IN_PROCESSING'],
    SHIPPED:          ['DELIVERED', 'READY_FOR_PICKUP'],
    DELIVERED:        ['SHIPPED'],
    // Legacy / removed statuses — allow advancing into the current flow
    PRINTED:          ['READY_FOR_PICKUP', 'IN_PROCESSING'],
    PACKING:          ['READY_FOR_PICKUP', 'IN_PROCESSING'],
    QC_PASSED:        ['READY_FOR_PICKUP', 'IN_PROCESSING'],
    INVOICED:         ['READY_FOR_PICKUP', 'IN_PROCESSING'],
    ACTIVE:           ['DELIVERED'],
    completed:        ['NEW', 'IN_PROCESSING'],
    processing:       ['NEW', 'IN_PROCESSING'],
    dispatched:       ['SHIPPED', 'DELIVERED'],
    delivered:        ['DELIVERED'],
    pending:          ['NEW'],
    failed:           [],
};

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const body = await req.json();
    const { status, trackingNumber, opsNotes, qcChecks, force, shippingAddress, shippingCity, shippingState, shippingPincode } = body;

    const order = await prisma.order.findUnique({ where: { id } });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    // Validate transition unless admin forces it
    if (status && !force) {
        const allowed = TRANSITIONS[order.status] ?? [];
        if (!allowed.includes(status)) {
            return NextResponse.json(
                {
                    error: `Cannot transition from ${order.status} → ${status}`,
                    allowedNext: allowed,
                },
                { status: 400 },
            );
        }
    }

    const data: Record<string, unknown> = { updatedAt: new Date() };

    if (status) {
        data.status = status;
        // Auto-set timestamps on specific transitions
        if (status === 'SHIPPED' && !order.dispatchedAt) data.dispatchedAt = new Date();
        if (status === 'DELIVERED' && !order.deliveryDate) data.deliveryDate = new Date();
    }
    if (trackingNumber   !== undefined) data.trackingNumber   = trackingNumber;
    if (opsNotes         !== undefined) data.opsNotes         = opsNotes;
    if (qcChecks         !== undefined) data.qcChecks         = qcChecks;
    if (shippingAddress  !== undefined) data.shippingAddress  = shippingAddress;
    if (shippingCity     !== undefined) data.shippingCity     = shippingCity;
    if (shippingState    !== undefined) data.shippingState    = shippingState;
    if (shippingPincode  !== undefined) data.shippingPincode  = shippingPincode;

    const statusChanged = Boolean(status && status !== order.status);
    const updated = await prisma.order.update({ where: { id }, data });

    // Email (+ WhatsApp on SHIPPED / DELIVERED) the customer on forward ops stage changes.
    if (statusChanged && status && isForwardOrderTransition(order.status, status)) {
        setImmediate(() => {
            notifyUserOrderStatusEmail({
                userId: updated.userId,
                status: updated.status,
                orderId: updated.id,
                uvOrderId: updated.uvOrderId,
                amount: updated.amount,
                currency: updated.currency,
                trackingNumber: updated.trackingNumber,
                shippingAddress: updated.shippingAddress,
            }).catch((err) =>
                console.error('[ops/orders] order lifecycle email error:', err),
            );

            if (status === 'SHIPPED') {
                sendUserOrderShipped(updated.userId, updated.id).catch((err) =>
                    console.error('[ops/orders] order shipped WhatsApp error:', err),
                );
            }

            if (status === 'DELIVERED') {
                sendUserOrderDelivered(updated.userId, updated.id).catch((err) =>
                    console.error('[ops/orders] order delivered WhatsApp error:', err),
                );
            }
        });
    }

    return NextResponse.json({ success: true, order: updated });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const order = await prisma.order.findUnique({
        where: { id },
        include: { user: { select: { id: true, name: true, phoneNumber: true, gender: true, age: true } } },
    });
    if (!order) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const ipd = await prisma.iPD.findFirst({
        where: { userId: order.userId, state: { in: ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW'] } },
        orderBy: { version: 'desc' },
        select: { clinicalEvaluation: true, nutrientPlan: true },
    });

    let ipdStack = null;
    if (ipd?.clinicalEvaluation) {
        const ce = ipd.clinicalEvaluation as Record<string, any>;
        const stack = ce.stack;
        if (stack && Array.isArray(stack.mandatory)) {
            ipdStack = {
                mandatory: stack.mandatory,
                optional: Array.isArray(stack.optional) ? stack.optional : [],
            };
        }
    }

    return NextResponse.json({ order, ipdStack, allowedNext: TRANSITIONS[order.status] ?? [] });
}

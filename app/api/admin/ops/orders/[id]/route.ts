import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import { notifyUserOrderStatusEmail, isForwardOrderTransition } from '@/lib/email/orderLifecycleEmails';

// Valid forward transitions per the ops lifecycle
const TRANSITIONS: Record<string, string[]> = {
    NEW:              ['IN_PROCESSING'],
    IN_PROCESSING:    ['PRINTED', 'NEW'],           // can step back to NEW
    PRINTED:          ['PACKING', 'IN_PROCESSING'],
    PACKING:          ['QC_PASSED', 'PRINTED'],
    QC_PASSED:        ['INVOICED', 'PACKING'],       // INVOICED = phase 4, manual for now
    INVOICED:         ['READY_FOR_PICKUP', 'QC_PASSED'],
    READY_FOR_PICKUP: ['SHIPPED', 'INVOICED'],
    SHIPPED:          ['DELIVERED', 'READY_FOR_PICKUP'],
    DELIVERED:        ['ACTIVE', 'SHIPPED'],
    ACTIVE:           [],
    // Legacy statuses — allow advancing to NEW
    completed:        ['NEW', 'IN_PROCESSING'],
    processing:       ['NEW', 'IN_PROCESSING'],
    dispatched:       ['SHIPPED', 'DELIVERED'],
    delivered:        ['ACTIVE'],
    pending:          ['NEW'],
    failed:           [],
};

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const body = await req.json();
    const { status, trackingNumber, opsNotes, qcChecks, day1ConfirmedBy, force } = body;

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
        if (status === 'ACTIVE') {
            data.day1ConfirmedAt = new Date();
            data.day1ConfirmedBy = day1ConfirmedBy ?? 'ops';
        }
    }
    if (trackingNumber !== undefined) data.trackingNumber = trackingNumber;
    if (opsNotes     !== undefined) data.opsNotes      = opsNotes;
    if (qcChecks     !== undefined) data.qcChecks      = qcChecks;

    const statusChanged = Boolean(status && status !== order.status);
    const updated = await prisma.order.update({ where: { id }, data });

    // Email the customer on forward ops stage changes (when they have an email).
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

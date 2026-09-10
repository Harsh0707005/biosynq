import { NextRequest, NextResponse, after } from 'next/server';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma/db';
import { generateUvOrderId } from '@/lib/payment/uvOrderId';
import { finalizePaidOrderExtras } from '@/lib/payment/persistPaidOrder';
import { getFoundersDiscountAmount } from '@/lib/payment/foundersDiscount';
import { getCurrentKitPricing } from '@/lib/pricing/getCurrentKitPricing';
import { sendPhase3PaymentConfirmed } from '@/lib/whatsapp/journey/phase3Messages';
import { notifyUserOrderStatusEmail } from '@/lib/email/orderLifecycleEmails';
import { notifyAdminsOrderEnteredOps } from '@/lib/ops/notifyAdminsOrderEnteredOps';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

/** IPD states where the plan is already visible to the user and payment can be recorded. */
const RELEASED_STATES = ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW'];

/** Order statuses that already count as a paid kit order. */
const NON_PAID_STATUSES = ['pending', 'failed', 'created'];

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

/**
 * Record an offline/manual payment for a released IPD: creates a paid kit order so the
 * user moves to "Onboarded" and the order shows up in the Ops panel, without the user
 * having to go through Razorpay checkout.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    if (!isAdminAuthed(cookieStore.get(COOKIE_NAME)?.value)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    let body: { amount?: number; note?: string } = {};
    try {
        body = await req.json();
    } catch {
        body = {};
    }

    const ipd = await prisma.iPD.findUnique({
        where: { id },
        select: { id: true, userId: true, state: true, foundersDiscount: true },
    });
    if (!ipd) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    if (!RELEASED_STATES.includes(ipd.state)) {
        return NextResponse.json(
            { error: `Cannot mark paid — IPD state is ${ipd.state}. Release it to the user first.` },
            { status: 400 },
        );
    }

    const existingPaidKits = await prisma.order.findMany({
        where: {
            userId: ipd.userId,
            OR: [{ uvOrderId: { not: null } }, { status: { notIn: NON_PAID_STATUSES } }],
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true, uvOrderId: true, status: true },
    });
    // Allow Month 1 + Month 2 mark-paid; block further cycles until Month 3 loop is built.
    if (existingPaidKits.length >= 2) {
        return NextResponse.json(
            {
                error: `This user already has ${existingPaidKits.length} paid kit orders (Month 2 is the current max).`,
                order: existingPaidKits[0],
            },
            { status: 409 },
        );
    }

    // Amount: admin override if provided, else the user's personalised kit price
    // (mandatory stack only) minus the Founders Benefit when it was applied at release.
    let amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount < 0) {
        const kit = await getCurrentKitPricing(ipd.userId);
        if (!kit.price || kit.price <= 0) {
            return NextResponse.json(
                { error: 'Kit pricing is not available for this user yet — pass an amount explicitly.' },
                { status: 400 },
            );
        }
        amount = kit.price;
    }
    const foundersDiscountAmount = getFoundersDiscountAmount(
        ipd.foundersDiscount,
        existingPaidKits.length,
    );
    const originalAmount = Math.round(amount);
    const payableAmount = Math.max(0, originalAmount - foundersDiscountAmount);

    const uvOrderId = await generateUvOrderId();
    const order = await prisma.order.create({
        data: {
            userId: ipd.userId,
            orderId: `admin_paid_${Date.now()}`,
            uvOrderId,
            amount: payableAmount,
            originalAmount,
            discountAmount: foundersDiscountAmount,
            currency: 'INR',
            status: 'NEW',
            paymentGateway: 'admin_manual',
            paymentId: null,
            opsNotes: (typeof body.note === 'string' && body.note.trim())
                ? `Marked paid by admin: ${body.note.trim()}`
                : 'Marked paid by admin (offline payment)',
        },
    });

    // Builds the paid stack snapshot from the approved IPD + allocates the UV patient id,
    // exactly as a Razorpay-verified payment would.
    await finalizePaidOrderExtras(ipd.userId, order.id);

    await prisma.iPDChangeLog.create({
        data: {
            ipdId: id,
            actor: 'admin',
            action: 'admin_mark_paid',
            summary: `Payment recorded manually — order ${uvOrderId} created (₹${payableAmount})`,
        },
    });

    after(async () => {
        await Promise.allSettled([
            sendPhase3PaymentConfirmed(ipd.userId, order.id).catch((err) =>
                console.error('[mark-paid] phase3 payment_confirmed hook error:', err),
            ),
            notifyUserOrderStatusEmail({
                userId: ipd.userId,
                status: 'NEW',
                orderId: order.id,
                uvOrderId: order.uvOrderId,
                amount: order.amount,
                currency: order.currency,
                shippingAddress: order.shippingAddress,
            }).catch((err) => console.error('[mark-paid] order lifecycle email error:', err)),
            notifyAdminsOrderEnteredOps({
                userId: ipd.userId,
                orderId: order.id,
                uvOrderId: order.uvOrderId,
                amount: order.amount,
                currency: order.currency,
            }).catch((err) => console.error('[mark-paid] admin ops notification error:', err)),
        ]);
    });

    return NextResponse.json({
        success: true,
        order: { id: order.id, uvOrderId: order.uvOrderId, amount: order.amount, status: order.status },
    });
}

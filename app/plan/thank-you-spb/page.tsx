import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { UNPAID_ORDER_STATUSES } from '@/lib/plan/bloodStep';
import { PLAN_THANK_YOU_PATH } from '@/lib/quiz/quizParts';
import PlanThankYou from '@/components/plan/PlanThankYou';
import PurchasePixel from '@/components/analytics/PurchasePixel';

export const metadata: Metadata = {
    title: 'Thank you · Uveraa',
    description: 'Your package is reserved. One step left before the rest of your questionnaire.',
    robots: { index: false, follow: false },
};

// Per-request: this page means "a payment just succeeded" and must be decided fresh every time.
export const dynamic = 'force-dynamic';

/** The newest paid order whose success page has not been shown, paid within the last two hours. */
async function findFreshPaidOrder(userId: string) {
    return prisma.order.findFirst({
        where: {
            userId,
            status: { notIn: UNPAID_ORDER_STATUSES },
            thankYouViewedAt: null,
            // Meta only matches a browser event to a server one within 48 hours, and a sale is "just now"
            // or it is not a thank-you at all: a stale link opened later must not report it a second time.
            createdAt: { gte: new Date(Date.now() - 2 * 60 * 60 * 1000) },
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true, amount: true, currency: true },
    });
}

/**
 * The payment-success page, shown ONCE per paid order.
 *
 * Meta's Purchase rule keys on this URL, and a URL carries no proof of payment, so it must be
 * impossible to reach without one: no session, no paid order, or a page already shown for the order
 * all go elsewhere. Everything people return to later (blood work, uploads, Part 2) lives on
 * PLAN_THANK_YOU_PATH instead.
 */
export default async function PlanThankYouPage() {
    const session = await getSession();
    if (!session?.userId) redirect('/plan');

    const order = await findFreshPaidOrder(session.userId);

    if (!order) {
        const paidBefore = await prisma.order.findFirst({
            where: { userId: session.userId, status: { notIn: UNPAID_ORDER_STATUSES } },
            select: { id: true },
        });
        redirect(paidBefore ? PLAN_THANK_YOU_PATH : '/plan');
    }

    // Claimed before rendering, so a refresh, a second tab or a prefetch cannot show it twice.
    const claimed = await prisma.order.updateMany({
        where: { id: order.id, thankYouViewedAt: null },
        data: { thankYouViewedAt: new Date() },
    });
    if (claimed.count === 0) redirect(PLAN_THANK_YOU_PATH);

    return (
        <>
            <PurchasePixel orderId={order.id} value={order.amount} currency={order.currency || 'INR'} />
            <PlanThankYou />
        </>
    );
}

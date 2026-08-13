import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { sendDay1ReminderOptIn } from '@/lib/whatsapp/medicineReminders/messages';
import { getIstClock } from '@/lib/time/ist';

// User-driven start of the 30-day cycle — "start today" or a backdated pick, never a
// future date and never auto-derived from account creation or kit release.
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json().catch(() => ({}));
        const dateInput = typeof body?.date === 'string' ? body.date : null;

        const istToday = getIstClock().dateKey;
        const today = new Date(`${istToday}T00:00:00+05:30`);

        let startDate = today;
        if (dateInput) {
            // Accept YYYY-MM-DD as an IST calendar date.
            const isoDay = /^\d{4}-\d{2}-\d{2}$/.test(dateInput)
                ? dateInput
                : getIstClock(new Date(dateInput)).dateKey;
            if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDay) || Number.isNaN(Date.parse(`${isoDay}T00:00:00+05:30`))) {
                return NextResponse.json({ error: 'Invalid date' }, { status: 400 });
            }
            if (isoDay > istToday) {
                return NextResponse.json({ error: 'Start date cannot be in the future' }, { status: 400 });
            }
            startDate = new Date(`${isoDay}T00:00:00+05:30`);
        }

        const existing = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { day1StartDate: true },
        });

        await prisma.user.update({
            where: { id: session.userId },
            data: { day1StartDate: startDate },
        });

        // Wire Order.day1Confirmed* on the most recent delivered/shipped kit order.
        const order = await prisma.order.findFirst({
            where: {
                userId: session.userId,
                OR: [
                    { status: { in: ['DELIVERED', 'delivered', 'SHIPPED', 'shipped', 'ACTIVE', 'ACTIVE_CYCLE'] } },
                    { deliveryDate: { not: null } },
                ],
            },
            orderBy: { createdAt: 'desc' },
            select: { id: true, day1ConfirmedAt: true },
        });
        if (order && !order.day1ConfirmedAt) {
            await prisma.order.update({
                where: { id: order.id },
                data: {
                    day1ConfirmedAt: new Date(),
                    day1ConfirmedBy: 'web',
                },
            });
        } else if (!order) {
            // Fallback: latest paid order for this user.
            const latest = await prisma.order.findFirst({
                where: {
                    userId: session.userId,
                    status: { notIn: ['pending', 'failed'] },
                },
                orderBy: { createdAt: 'desc' },
                select: { id: true, day1ConfirmedAt: true },
            });
            if (latest && !latest.day1ConfirmedAt) {
                await prisma.order.update({
                    where: { id: latest.id },
                    data: {
                        day1ConfirmedAt: new Date(),
                        day1ConfirmedBy: 'web',
                    },
                });
            }
        }

        // First time Day 1 is marked → send WhatsApp opt-in (Template 1). Never re-send on re-POST.
        if (!existing?.day1StartDate) {
            void sendDay1ReminderOptIn(session.userId);
        }

        return NextResponse.json({ success: true, day1StartDate: startDate.toISOString() });
    } catch (error) {
        console.error('Day1 start POST Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

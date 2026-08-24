import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { CONSULTATION_PENDING_STATUSES } from '@/lib/consultation/status';
import {
    isBookingDateBlockedByNextDayCutoff,
    parseBookingDateToIstKey,
} from '@/lib/time/ist';

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const existingPending = await prisma.consultation.findFirst({
            where: {
                userId: session.userId,
                status: { in: [...CONSULTATION_PENDING_STATUSES] },
            },
            orderBy: { createdAt: 'desc' },
        });

        if (existingPending) {
            return NextResponse.json(
                {
                    error: 'already_pending',
                    message: 'You already have a consultation request in progress.',
                },
                { status: 409 },
            );
        }

        const body = await req.json().catch(() => ({}));
        const preferredDate = typeof body.preferredDate === 'string' ? body.preferredDate : undefined;
        const preferredTime = typeof body.preferredTime === 'string' ? body.preferredTime : undefined;

        let preferredDateVal: Date | null = null;
        let slotDateKey: string | null = null;
        if (preferredDate) {
            slotDateKey = parseBookingDateToIstKey(preferredDate);
            if (!slotDateKey) {
                return NextResponse.json({ error: 'Invalid date' }, { status: 400 });
            }
            // After 22:00 IST, the entire next IST calendar day is closed for booking.
            if (isBookingDateBlockedByNextDayCutoff(slotDateKey)) {
                return NextResponse.json(
                    {
                        error:
                            'Bookings for tomorrow are closed after 10:00 PM IST. Please choose another date.',
                    },
                    { status: 400 },
                );
            }
        }

        if (slotDateKey && preferredTime) {
            preferredDateVal = new Date(`${slotDateKey}T${preferredTime}:00+05:30`);
            if (Number.isNaN(preferredDateVal.getTime())) {
                return NextResponse.json({ error: 'Invalid date or time' }, { status: 400 });
            }
        } else if (slotDateKey) {
            preferredDateVal = new Date(`${slotDateKey}T12:00:00+05:30`);
            if (Number.isNaN(preferredDateVal.getTime())) {
                return NextResponse.json({ error: 'Invalid date' }, { status: 400 });
            }
        }

        const booking = await prisma.consultation.create({
            data: {
                userId: session.userId,
                status: 'pending',
                preferredDate: preferredDateVal,
            },
        });

        return NextResponse.json({
            success: true,
            bookingId: booking.id,
            status: booking.status,
        });
    } catch (error) {
        console.error('Consultation Booking Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

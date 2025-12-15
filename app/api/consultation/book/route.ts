import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { preferredDate, preferredTime } = await req.json();

        if (!preferredDate || !preferredTime) {
            return NextResponse.json({ error: 'Date and time required' }, { status: 400 });
        }

        // Combine date and time
        const dateTime = new Date(`${preferredDate}T${preferredTime}:00`);

        const booking = await prisma.consultation.create({
            data: {
                userId: session.userId,
                status: 'requested',
                preferredDate: dateTime,
            },
        });

        return NextResponse.json({ success: true, bookingId: booking.id });

    } catch (error) {
        console.error('Consultation Booking Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { notifyAdminsBloodTestScheduled } from '@/lib/whatsapp/journey/adminMessages';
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

        const duplicate = await prisma.bloodReport.findFirst({
            where: {
                userId: session.userId,
                OR: [
                    { reportType: 'uploaded' },
                    { reportType: 'thyrocare', status: { not: 'cancelled' } },
                ],
            },
        });
        if (duplicate) {
            return NextResponse.json(
                { error: 'You already have a blood test upload or booking on file.' },
                { status: 409 },
            );
        }

        const body = await req.json();
        const { date, time, address, mainAddress, city, state, pincode, paymentType } = body;

        if (!date || !time || !address) {
            return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
        }

        const slotDateKey = parseBookingDateToIstKey(String(date));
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

        const resolvedPaymentType =
            paymentType === 'postpaid' ? 'postpaid' : 'prepaid';

        // Create a proper Date object combining date and time
        // Assuming date is YYYY-MM-DD and time is HH:MM

        console.log('Received booking request:', { date: slotDateKey, time });

        let scheduledDateTime;
        try {
            // time format: "07:00 AM - 08:00 AM"
            // Extract start time: "07:00 AM"
            const startTime = time.split(' - ')[0];
            const dateTimeString = `${slotDateKey} ${startTime}`;
            scheduledDateTime = new Date(dateTimeString);

            if (isNaN(scheduledDateTime.getTime())) {
                // Fallback if that format fails
                scheduledDateTime = new Date(`${slotDateKey}T09:00:00`);
            }
            if (isNaN(scheduledDateTime.getTime())) {
                throw new Error('Invalid timestamp');
            }
        } catch (e) {
            console.error('Date parsing failed, using current time fallback:', e);
            scheduledDateTime = new Date();
        }

        // Mock ID
        const mockAppointmentId = `APT_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

        const notes = [
            'Website booking',
            `Address: ${String(address).trim()}`,
            `Requested date: ${slotDateKey}`,
            `Requested time: ${time}`,
        ].join('\n');

        // Save to database
        await prisma.bloodReport.create({
            data: {
                userId: session.userId,
                reportType: 'thyrocare',
                status: 'scheduled',
                appointmentId: mockAppointmentId,
                appointmentDate: scheduledDateTime,
                notes,
                paymentType: resolvedPaymentType,
                collectionAddress: String(address).trim(),
                collectionMainAddress: typeof mainAddress === 'string' && mainAddress.trim() ? mainAddress.trim() : null,
                collectionCity: typeof city === 'string' && city.trim() ? city.trim() : null,
                collectionState: typeof state === 'string' && state.trim() ? state.trim() : null,
                collectionPincode: typeof pincode === 'string' && pincode.trim() ? pincode.trim() : null,
                requestedDate: slotDateKey,
                requestedTime: time,
            }
        });

        const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { name: true, phoneNumber: true, whatsappNumber: true },
        });

        const fullAddress = [
            String(address).trim(),
            typeof mainAddress === 'string' ? mainAddress.trim() : '',
            typeof city === 'string' ? city.trim() : '',
            typeof state === 'string' ? state.trim() : '',
            typeof pincode === 'string' ? pincode.trim() : '',
        ]
            .filter(Boolean)
            .join(', ');

        void notifyAdminsBloodTestScheduled({
            userId: session.userId,
            patientName: user?.name || 'Unknown patient',
            patientPhone: user?.phoneNumber || user?.whatsappNumber || null,
            date: slotDateKey,
            time,
            address: fullAddress,
            paymentType: resolvedPaymentType === 'postpaid' ? 'Pay on collection' : 'Prepaid',
        });

        // Simulate API delay
        await new Promise(resolve => setTimeout(resolve, 1000));

        return NextResponse.json({
            success: true,
            appointmentId: mockAppointmentId,
            status: 'scheduled',
            scheduledFor: `${slotDateKey} at ${time}`,
            provider: 'Thyrocare (Mock)',
            message: 'Home collection scheduled successfully'
        });

    } catch (error) {
        console.error('Booking Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

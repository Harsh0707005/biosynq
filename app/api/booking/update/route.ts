import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { notifyAdminsBloodTestUpdated } from '@/lib/whatsapp/journey/adminMessages';
import { rebuildBookingNotes } from '@/lib/blood-report/parseBookingNotes';
import {
    isBloodTestDateBlocked,
    parseBookingDateToIstKey,
    slotStartToDate,
} from '@/lib/time/ist';

export async function PATCH(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json();
        const { date, time } = body;

        if (!date || !time) {
            return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
        }

        const slotDateKey = parseBookingDateToIstKey(String(date));
        if (!slotDateKey) {
            return NextResponse.json({ error: 'Invalid date' }, { status: 400 });
        }

        if (isBloodTestDateBlocked(slotDateKey)) {
            return NextResponse.json(
                {
                    error:
                        'Home collection for tomorrow closes at 8:00 PM IST. Please choose a later date.',
                },
                { status: 400 },
            );
        }

        const report = await prisma.bloodReport.findFirst({
            where: {
                userId: session.userId,
                reportType: 'thyrocare',
                // A request the team has not confirmed yet can be moved too.
                status: { in: ['scheduled', 'pending'] },
            },
            orderBy: { createdAt: 'desc' },
        });

        if (!report) {
            return NextResponse.json(
                { error: 'No scheduled blood test found to update.' },
                { status: 404 },
            );
        }

        const oldDate = report.requestedDate ?? '';
        const oldTime = report.requestedTime ?? '';
        const unchanged = oldDate === slotDateKey && oldTime === time;

        const scheduledDateTime = slotStartToDate(slotDateKey, String(time));
        const notes = rebuildBookingNotes(report.notes, slotDateKey, time);

        await prisma.bloodReport.update({
            where: { id: report.id },
            data: {
                appointmentDate: scheduledDateTime,
                requestedDate: slotDateKey,
                requestedTime: time,
                notes,
            },
        });

        if (!unchanged) {
            const user = await prisma.user.findUnique({
                where: { id: session.userId },
                select: { name: true, phoneNumber: true, whatsappNumber: true },
            });
            const addressParts = [
                report.collectionAddress,
                report.collectionMainAddress,
                report.collectionCity,
                report.collectionState,
                report.collectionPincode,
            ].filter((part): part is string => typeof part === 'string' && part.trim().length > 0);

            void notifyAdminsBloodTestUpdated({
                userId: session.userId,
                patientName: user?.name || 'Unknown patient',
                patientPhone: user?.phoneNumber || user?.whatsappNumber || null,
                oldDate: oldDate || '—',
                oldTime: oldTime || '—',
                newDate: slotDateKey,
                newTime: time,
                address: addressParts.join(', ') || '—',
            });
        }

        return NextResponse.json({
            success: true,
            status: 'scheduled',
            scheduledFor: `${slotDateKey} at ${time}`,
            message: unchanged
                ? 'Appointment unchanged.'
                : 'Home collection rescheduled successfully.',
        });
    } catch (error) {
        console.error('Booking Update Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const existingAny = await prisma.bloodReport.findFirst({
            where: {
                userId: session.userId,
                OR: [
                    { reportType: 'uploaded' },
                    { reportType: 'thyrocare', status: { not: 'cancelled' } },
                ],
            },
        });
        if (existingAny) {
            return NextResponse.json(
                { error: 'You already have a blood test upload or booking on file.' },
                { status: 409 },
            );
        }

        // Create a blood report entry with 'pending' status
        // User will schedule date/time later or it will be scheduled automatically
        const mockAppointmentId = `APT_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

        const bloodReport = await prisma.bloodReport.create({
            data: {
                userId: session.userId,
                reportType: 'thyrocare',
                status: 'pending',
                appointmentId: mockAppointmentId,
            },
        });

        return NextResponse.json({
            success: true,
            appointmentId: mockAppointmentId,
            status: 'pending',
            message: 'Blood test request created. Our team will contact you to schedule the appointment.',
        });

    } catch (error) {
        console.error('Blood Test Scheduling Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}


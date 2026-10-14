import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { notifyAdminsBloodTestCancelled } from '@/lib/whatsapp/journey/adminMessages';

export async function POST() {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const report = await prisma.bloodReport.findFirst({
            where: {
                userId: session.userId,
                reportType: 'thyrocare',
                status: 'scheduled',
            },
            orderBy: { createdAt: 'desc' },
        });

        if (!report) {
            return NextResponse.json(
                { error: 'No scheduled blood test found to cancel.' },
                { status: 404 },
            );
        }

        const cancelledDate = report.requestedDate ?? '';
        const cancelledTime = report.requestedTime ?? '';

        await prisma.bloodReport.update({
            where: { id: report.id },
            data: { status: 'cancelled' },
        });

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

        void notifyAdminsBloodTestCancelled({
            userId: session.userId,
            patientName: user?.name || 'Unknown patient',
            patientPhone: user?.phoneNumber || user?.whatsappNumber || null,
            date: cancelledDate || '—',
            time: cancelledTime || '—',
            address: addressParts.join(', ') || '—',
        });

        return NextResponse.json({
            success: true,
            status: 'cancelled',
            message: 'Home collection cancelled successfully.',
        });
    } catch (error) {
        console.error('Booking Cancel Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

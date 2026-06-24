import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';

export async function GET() {
    const isAuthed = await getAdminSession();
    if (!isAuthed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const [consultations, ipds, bloodTests, waitlist] = await Promise.all([
        // unresolved consultations
        prisma.consultation.count({
            where: { status: { notIn: ['done', 'completed', 'cancelled'] } },
        }),
        // IPDs awaiting doctor review
        prisma.iPD.count({
            where: { state: 'STACK_GENERATED' },
        }),
        // active blood reports (not yet completed/analyzed)
        prisma.bloodReport.count({
            where: { status: { notIn: ['completed', 'analyzed'] } },
        }),
        // total waitlist signups
        prisma.waitlistUser.count(),
    ]);

    return NextResponse.json({ consultations, ipds, bloodTests, waitlist });
}

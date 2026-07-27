import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';

/**
 * Unread/unopened counts for admin sidebar badges.
 * Response keys stay backwards-compatible; values are now unread counts
 * (isOpened === false), not workflow totals.
 */
export async function GET() {
    const isAuthed = await getAdminSession();
    if (!isAuthed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const unreadWhere = { isOpened: false };

    const [consultations, ipds, bloodTests, waitlist, users] = await Promise.all([
        prisma.consultation.count({ where: unreadWhere }),
        prisma.iPD.count({ where: unreadWhere }),
        prisma.bloodReport.count({ where: unreadWhere }),
        prisma.waitlistUser.count({ where: unreadWhere }),
        prisma.user.count({ where: unreadWhere }),
    ]);

    return NextResponse.json({ consultations, ipds, bloodTests, waitlist, users });
}

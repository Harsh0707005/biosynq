import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'biosynq-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'biosynq-secret'))
        .digest('hex');
    return token === expected;
}

export async function GET(req: NextRequest) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;

    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [
        totalUsers,
        totalOrders,
        pendingOrders,
        completedOrders,
        totalRevenue,
        pendingBloodTests,
        scheduledBloodTests,
        completedBloodTests,
        totalIPDs,
        activeIPDs,
        waitlistCount,
        recentUsers,
    ] = await Promise.all([
        prisma.user.count(),
        prisma.order.count(),
        prisma.order.count({ where: { status: 'pending' } }),
        prisma.order.count({ where: { status: 'completed' } }),
        prisma.order.aggregate({ _sum: { amount: true }, where: { status: 'completed' } }),
        prisma.bloodReport.count({ where: { status: 'pending' } }),
        prisma.bloodReport.count({ where: { status: 'scheduled' } }),
        prisma.bloodReport.count({ where: { status: { in: ['completed', 'analyzed'] } } }),
        prisma.iPD.count(),
        prisma.iPD.count({ where: { state: 'ACTIVE_CYCLE' } }),
        prisma.waitlistUser.count(),
        prisma.user.count({
            where: {
                createdAt: {
                    gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
                },
            },
        }),
    ]);

    return NextResponse.json({
        users: {
            total: totalUsers,
            recentWeek: recentUsers,
        },
        orders: {
            total: totalOrders,
            pending: pendingOrders,
            completed: completedOrders,
            revenue: totalRevenue._sum.amount || 0,
        },
        bloodTests: {
            pending: pendingBloodTests,
            scheduled: scheduledBloodTests,
            completed: completedBloodTests,
        },
        ipds: {
            total: totalIPDs,
            active: activeIPDs,
        },
        waitlist: {
            total: waitlistCount,
        },
    });
}

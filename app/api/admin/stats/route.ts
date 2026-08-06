import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import {
    deriveUserLastStep,
    lastStepUserSelect,
    type LastStepKey,
} from '@/lib/journey/lastStepSegments';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

interface Metric {
    total: number;
    recentDay: number;
    recentWeek: number;
}

function emptyMetric(): Metric {
    return { total: 0, recentDay: 0, recentWeek: 0 };
}

export async function GET() {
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
        recentDayUsers,
        usersForLastSteps,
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
        prisma.user.count({
            where: {
                createdAt: {
                    gte: new Date(Date.now() - 24 * 60 * 60 * 1000),
                },
            },
        }),
        prisma.user.findMany({ select: lastStepUserSelect }),
    ]);

    const lastSteps: Record<LastStepKey, Metric> = {
        leads: emptyMetric(),
        questionnaireFilled: emptyMetric(),
        bloodWorkScheduled: emptyMetric(),
        ipdDoctorApproval: emptyMetric(),
        adminApproval: emptyMetric(),
        releasedToUser: emptyMetric(),
        paidUsers: emptyMetric(),
        month1Users: emptyMetric(),
        month2Users: emptyMetric(),
    };
    const now = Date.now();
    const dayCutoff = now - 24 * 60 * 60 * 1000;
    const weekCutoff = now - 7 * 24 * 60 * 60 * 1000;

    for (const user of usersForLastSteps) {
        const { key, reachedAt } = deriveUserLastStep(user);
        if (!key) continue;

        const metric = lastSteps[key];
        metric.total += 1;
        if (reachedAt.getTime() >= dayCutoff) metric.recentDay += 1;
        if (reachedAt.getTime() >= weekCutoff) metric.recentWeek += 1;
    }

    return NextResponse.json({
        users: {
            total: totalUsers,
            recentWeek: recentUsers,
            recentDay: recentDayUsers,
        },
        lastSteps,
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

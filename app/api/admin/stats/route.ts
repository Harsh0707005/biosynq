import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { getAdminApproval } from '@/lib/ipd/adminApproval';
import {
    deriveJourneyStatus,
    isPaidOrderStatus,
    type JourneyStatus,
} from '@/lib/journey/userJourneyStatus';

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

type LastStepKey =
    | 'leads'
    | 'questionnaireFilled'
    | 'bloodWorkScheduled'
    | 'ipdDoctorApproval'
    | 'adminApproval'
    | 'releasedToUser'
    | 'paidUsers'
    | 'month1Users'
    | 'month2Users';

function emptyMetric(): Metric {
    return { total: 0, recentDay: 0, recentWeek: 0 };
}

function maxDate(...values: Array<Date | null | undefined>): Date | null {
    return values.reduce<Date | null>(
        (latest, value) => (!value || (latest && latest >= value) ? latest : value),
        null,
    );
}

function lastStepKey(status: JourneyStatus): LastStepKey | null {
    switch (status) {
        case 'LEADS':
            return 'leads';
        case 'QAIRE_FILLED':
            return 'questionnaireFilled';
        case 'BLOOD_WORK_SCHEDULED':
            return 'bloodWorkScheduled';
        case 'SAMPLE_COLLECTED':
        case 'IPD_GENERATED':
        case 'DOCTOR_APPROVED':
            return 'ipdDoctorApproval';
        case 'ADMIN_APPROVED':
            return 'adminApproval';
        case 'RELEASED_TO_USER':
            return 'releasedToUser';
        case 'ONBOARDED':
        case 'OPS_IN_PROGRESS':
        case 'DISPATCHED':
            return 'paidUsers';
        case 'MONTH_1_ACTIVE':
            return 'month1Users';
        case 'MONTH_2_ACTIVE':
            return 'month2Users';
        case 'DEACTIVATE':
            return null;
    }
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
        prisma.user.findMany({
            select: {
                createdAt: true,
                updatedAt: true,
                hasCompletedQuiz: true,
                day1StartDate: true,
                orders: {
                    orderBy: { createdAt: 'desc' },
                    take: 20,
                    select: { status: true, createdAt: true, uvOrderId: true },
                },
                bloodReports: {
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                    select: { status: true, createdAt: true, updatedAt: true },
                },
                ipds: {
                    orderBy: { version: 'desc' },
                    take: 1,
                    select: { state: true, clinicalEvaluation: true, updatedAt: true },
                },
            },
        }),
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
        const latestBlood = user.bloodReports[0] ?? null;
        const latestIPD = user.ipds[0] ?? null;
        const kitOrders = user.orders.filter(
            (order) => order.uvOrderId != null || !['pending', 'failed', 'created'].includes(order.status),
        );
        const paidOrders = kitOrders.filter((order) => isPaidOrderStatus(order.status));
        const status = deriveJourneyStatus({
            hasCompletedQuiz: user.hasCompletedQuiz,
            bloodStatus: latestBlood?.status ?? null,
            ipdState: latestIPD?.state ?? null,
            adminApprovedForDoctors: latestIPD
                ? getAdminApproval(latestIPD.clinicalEvaluation).adminApproved
                : false,
            orders: kitOrders,
            day1StartDate: user.day1StartDate,
            lastActivityAt: maxDate(
                user.updatedAt,
                latestBlood?.updatedAt,
                latestIPD?.updatedAt,
                ...user.orders.map((order) => order.createdAt),
            ),
        });
        const key = lastStepKey(status);
        if (!key) continue;

        let reachedAt = user.createdAt;
        if (status === 'QAIRE_FILLED') reachedAt = user.updatedAt;
        if (status === 'BLOOD_WORK_SCHEDULED' || status === 'SAMPLE_COLLECTED') {
            reachedAt = latestBlood?.updatedAt ?? latestBlood?.createdAt ?? user.updatedAt;
        }
        if (['IPD_GENERATED', 'ADMIN_APPROVED', 'DOCTOR_APPROVED', 'RELEASED_TO_USER'].includes(status)) {
            reachedAt = latestIPD?.updatedAt ?? user.updatedAt;
        }
        if (['ONBOARDED', 'OPS_IN_PROGRESS', 'DISPATCHED'].includes(status)) {
            reachedAt = paidOrders[0]?.createdAt ?? user.updatedAt;
        }
        if (status === 'MONTH_1_ACTIVE') {
            reachedAt = user.day1StartDate ?? paidOrders[0]?.createdAt ?? user.updatedAt;
        }
        if (status === 'MONTH_2_ACTIVE') {
            reachedAt = paidOrders[0]?.createdAt ?? user.updatedAt;
        }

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

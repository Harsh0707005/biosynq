import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { getAdminApproval } from '@/lib/ipd/adminApproval';
import {
    deriveJourneyStatus,
    journeyStatusLabel,
    JOURNEY_STATUSES,
    type JourneyStatus,
} from '@/lib/journey/userJourneyStatus';
import {
    IPD_GENERATION_TIMEOUT_MINUTES,
    IPD_GENERATION_TIMEOUT_MS,
} from '@/lib/ipd/generationJobConfig';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

function maxDate(...vals: Array<Date | string | null | undefined>): Date | null {
    let best: number | null = null;
    for (const v of vals) {
        if (!v) continue;
        const t = new Date(v).getTime();
        if (!Number.isFinite(t)) continue;
        if (best == null || t > best) best = t;
    }
    return best != null ? new Date(best) : null;
}

export async function GET(req: NextRequest) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await prisma.iPDGenerationJob.updateMany({
        where: {
            status: { in: ['PENDING', 'PROCESSING'] },
            startedAt: { lt: new Date(Date.now() - IPD_GENERATION_TIMEOUT_MS) },
        },
        data: {
            status: 'FAILED',
            completedAt: new Date(),
            error: `Generation timed out after ${IPD_GENERATION_TIMEOUT_MINUTES} minutes and was cancelled`,
        },
    });

    const { searchParams } = req.nextUrl;
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = parseInt(searchParams.get('limit') || '20', 10);
    const stateFilter = searchParams.get('state') || searchParams.get('journeyStatus') || '';
    const search = searchParams.get('search') || '';

    const userWhere = search
        ? { OR: [{ name: { contains: search, mode: 'insensitive' as const } }, { phoneNumber: { contains: search } }] }
        : {};
    const skip = (page - 1) * limit;

    const matchedUsers = search
        ? await prisma.user.findMany({
            where: userWhere,
            select: { id: true },
        })
        : null;
    const matchedUserIds = matchedUsers?.map(u => u.id) ?? [];
    if (search && matchedUserIds.length === 0) {
        return NextResponse.json({
            ipds: [],
            pagination: { total: 0, page, limit, pages: 0 },
        });
    }

    const latestPerUser = await prisma.iPD.groupBy({
        by: ['userId'],
        ...(search ? { where: { userId: { in: matchedUserIds } } } : {}),
        _max: { version: true },
    });

    if (latestPerUser.length === 0) {
        return NextResponse.json({
            ipds: [],
            pagination: { total: 0, page, limit, pages: 0 },
        });
    }

    const latestIpdWhere = {
        OR: latestPerUser
            .filter(row => row._max.version != null)
            .map(row => ({
                userId: row.userId,
                version: row._max.version!,
            })),
    };

    const [latestIpds, activeJobs] = await Promise.all([
        prisma.iPD.findMany({
            where: latestIpdWhere,
            orderBy: { createdAt: 'desc' },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        phoneNumber: true,
                        hasCompletedQuiz: true,
                        day1StartDate: true,
                        updatedAt: true,
                        bloodReports: {
                            orderBy: { createdAt: 'desc' },
                            take: 1,
                            select: { status: true, createdAt: true },
                        },
                        orders: {
                            orderBy: { createdAt: 'desc' },
                            take: 20,
                            select: { status: true, createdAt: true, uvOrderId: true },
                        },
                    },
                },
            },
        }),
        prisma.iPDGenerationJob.findMany({
            where: { status: { in: ['PENDING', 'PROCESSING'] } },
            select: { userId: true, ipdId: true, status: true, triggeredBy: true, startedAt: true },
        }),
    ]);

    const enriched = latestIpds.map((ipd) => {
        const adminApproval = getAdminApproval(ipd.clinicalEvaluation);
        const latestBlood = ipd.user.bloodReports[0] ?? null;
        const kitOrders = ipd.user.orders.filter(
            (o) => o.uvOrderId != null || !['pending', 'failed', 'created'].includes(o.status),
        );
        const lastActivityAt = maxDate(
            ipd.user.updatedAt,
            ipd.updatedAt,
            latestBlood?.createdAt,
            ...ipd.user.orders.map((o) => o.createdAt),
        );
        const journeyStatus = deriveJourneyStatus({
            hasCompletedQuiz: ipd.user.hasCompletedQuiz,
            bloodStatus: latestBlood?.status ?? null,
            ipdState: ipd.state,
            adminApprovedForDoctors: adminApproval.adminApproved,
            orders: kitOrders.map((o) => ({ status: o.status, createdAt: o.createdAt })),
            day1StartDate: ipd.user.day1StartDate,
            lastActivityAt,
        });
        return { ipd, adminApproval, journeyStatus, hasPaidOrder: kitOrders.length > 0 };
    });

    const isJourneyFilter = stateFilter && (JOURNEY_STATUSES as readonly string[]).includes(stateFilter);
    const filteredIpds = isJourneyFilter
        ? enriched.filter((row) => row.journeyStatus === (stateFilter as JourneyStatus))
        : stateFilter
          ? // Legacy raw IPD.state filter (if someone still passes DATA_CAPTURED etc.)
            enriched.filter((row) => row.ipd.state === stateFilter)
          : enriched;

    const total = filteredIpds.length;
    const pagedIpds = filteredIpds.slice(skip, skip + limit);

    const activeJobsByUserId = new Map(activeJobs.map(j => [j.userId, j]));
    const activeJobsByIpdId = new Map(activeJobs.filter(j => j.ipdId).map(j => [j.ipdId!, j]));

    return NextResponse.json({
        ipds: pagedIpds.map(({ ipd, adminApproval, journeyStatus, hasPaidOrder }) => {
            const jobByIpd = activeJobsByIpdId.get(ipd.id);
            const jobByUser = activeJobsByUserId.get(ipd.userId);
            const job = jobByIpd ?? jobByUser ?? null;
            return {
                id: ipd.id,
                userId: ipd.userId,
                userName: ipd.user.name,
                userPhone: ipd.user.phoneNumber,
                version: ipd.version,
                state: ipd.state,
                journeyStatus,
                journeyStatusLabel: journeyStatusLabel(journeyStatus),
                hasPaidOrder,
                foundersDiscount: ipd.foundersDiscount,
                reportType: ipd.reportType,
                isOpened: ipd.isOpened,
                createdAt: ipd.createdAt,
                updatedAt: ipd.updatedAt,
                ...adminApproval,
                questionnaire: ipd.questionnaire,
                secondaryQuestionnaire: ipd.secondaryQuestionnaire,
                labs: ipd.labs,
                bodyScores: ipd.bodyScores,
                clinicalEvaluation: ipd.clinicalEvaluation,
                nutrientPlan: ipd.nutrientPlan,
                pricing: ipd.pricing,
                generationJob: job
                    ? { status: job.status, triggeredBy: job.triggeredBy, startedAt: job.startedAt }
                    : null,
            };
        }),
        pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    });
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { getAdminApproval } from '@/lib/ipd/adminApproval';
import {
    deriveJourneyStatusForUser,
    hasBloodWorkPresent,
    kitOrders,
    journeyStatusLabel,
    JOURNEY_STATUSES,
    isJourneyReleasedToUser,
    journeyStatusRank,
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
    // Tab filters: admin_approval, available_to_release, released
    const tab = searchParams.get('tab') || 'all';
    const bloodWork = searchParams.get('bloodWork') || 'all';
    // Which cycle the person is on: 'first' = Month 1 only, 'repeat' = Month 2 and beyond,
    // or a bare number for one specific month. Independent of `tab`, so the two combine —
    // "Admin Approval required" + "Month 2+" is the queue Ayushi actually works from.
    //
    // These are cycle filters on *customers*, so they all require a paid kit order. Without
    // that, "Month 1" matched every lead who had ever had an IPD generated — the whole top of
    // the list — because an unpaid lead sits on cycleNumber 1 just like a paying month-1
    // customer does.
    const cycle = searchParams.get('cycle') || 'all';
    const sort = searchParams.get('sort') || 'created';
    const dir: 'asc' | 'desc' = searchParams.get('dir') === 'asc' ? 'asc' : 'desc';
    // The rest of the filter surface. Each is 'all' when off, so an absent param never narrows
    // anything, and any combination is legal — the client shows what is active so an empty
    // result is always traceable to the filters that produced it.
    const paid = searchParams.get('paid') || 'all';            // yes | no
    const bloodSource = searchParams.get('bloodSource') || 'all'; // uploaded | scheduled | none
    const doctor = searchParams.get('doctor') || 'all';        // released | pending
    const unread = searchParams.get('unread') || 'all';        // unread | read
    const founders = searchParams.get('founders') || 'all';    // yes | no
    const reportType = searchParams.get('reportType') || 'all';
    const dataPresent = searchParams.get('dataPresent') || 'all'; // (no_)stack | labs | pricing
    const startDate = searchParams.get('startDate') || '';
    const endDate = searchParams.get('endDate') || '';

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
                            take: 5,
                            select: {
                                status: true,
                                reportType: true,
                                fileUrl: true,
                                results: true,
                                textualExtract: true,
                                createdAt: true,
                                updatedAt: true,
                            },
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
        const hasBloodWork = hasBloodWorkPresent(ipd.user.bloodReports, ipd.labs);
        const latestActiveBlood = ipd.user.bloodReports.find(
            (br) => !(br.reportType === 'thyrocare' && br.status === 'cancelled'),
        );
        // BloodReport.reportType: 'uploaded' = self-upload; 'thyrocare' = scheduled home collection
        const bloodReportSource: 'uploaded' | 'scheduled' | null =
            latestActiveBlood?.reportType === 'uploaded'
                ? 'uploaded'
                : latestActiveBlood?.reportType === 'thyrocare'
                  ? 'scheduled'
                  : null;
        const userKitOrders = kitOrders(ipd.user.orders);
        // Mirrors what the admin table shows in the "Doctor access" column.
        const doctorReleased = ipd.state === 'DOCTOR_APPROVED' || adminApproval.adminApproved;
        const ce = (ipd.clinicalEvaluation ?? {}) as Record<string, unknown>;
        const stack = (ce.stack ?? {}) as Record<string, unknown>;
        const hasStack = Array.isArray(stack.mandatory) && stack.mandatory.length > 0;
        const hasLabs = ipd.labs != null && Object.keys(ipd.labs as object).length > 0;
        const hasPricing = ipd.pricing != null;
        const journeyStatus = deriveJourneyStatusForUser({
            hasCompletedQuiz: ipd.user.hasCompletedQuiz,
            updatedAt: ipd.user.updatedAt,
            day1StartDate: ipd.user.day1StartDate,
            orders: ipd.user.orders,
            bloodReports: ipd.user.bloodReports,
            ipd,
        });
        return {
            ipd,
            adminApproval,
            journeyStatus,
            hasPaidOrder: userKitOrders.length > 0,
            hasBloodWork,
            bloodReportSource,
            doctorReleased,
            hasStack,
            hasLabs,
            hasPricing,
        };
    });

    const isJourneyFilter = stateFilter && (JOURNEY_STATUSES as readonly string[]).includes(stateFilter);
    let filteredIpds = isJourneyFilter
        ? enriched.filter((row) => row.journeyStatus === (stateFilter as JourneyStatus))
        : stateFilter
          ? // Legacy raw IPD.state filter (if someone still passes DATA_CAPTURED etc.)
            enriched.filter((row) => row.ipd.state === stateFilter)
          : enriched;

    if (tab === 'admin_approval') {
        filteredIpds = filteredIpds.filter((row) => row.journeyStatus === 'IPD_GENERATED');
    } else if (tab === 'available_to_release') {
        filteredIpds = filteredIpds.filter((row) => row.journeyStatus === 'DOCTOR_APPROVED');
    } else if (tab === 'released' || tab === 'release') {
        filteredIpds = filteredIpds.filter((row) => isJourneyReleasedToUser(row.journeyStatus));
    }

    if (paid === 'yes') {
        filteredIpds = filteredIpds.filter((row) => row.hasPaidOrder);
    } else if (paid === 'no') {
        filteredIpds = filteredIpds.filter((row) => !row.hasPaidOrder);
    }

    if (bloodSource === 'none') {
        filteredIpds = filteredIpds.filter((row) => row.bloodReportSource == null);
    } else if (bloodSource === 'uploaded' || bloodSource === 'scheduled') {
        filteredIpds = filteredIpds.filter((row) => row.bloodReportSource === bloodSource);
    }

    if (doctor === 'released') {
        filteredIpds = filteredIpds.filter((row) => row.doctorReleased);
    } else if (doctor === 'pending') {
        filteredIpds = filteredIpds.filter((row) => !row.doctorReleased);
    }

    if (unread === 'unread') {
        filteredIpds = filteredIpds.filter((row) => row.ipd.isOpened === false);
    } else if (unread === 'read') {
        filteredIpds = filteredIpds.filter((row) => row.ipd.isOpened !== false);
    }

    if (founders === 'yes') {
        filteredIpds = filteredIpds.filter((row) => row.ipd.foundersDiscount);
    } else if (founders === 'no') {
        filteredIpds = filteredIpds.filter((row) => !row.ipd.foundersDiscount);
    }

    if (reportType !== 'all') {
        filteredIpds = filteredIpds.filter((row) => row.ipd.reportType === reportType);
    }

    if (dataPresent !== 'all') {
        const want = !dataPresent.startsWith('no_');
        const field = dataPresent.replace(/^no_/, '');
        filteredIpds = filteredIpds.filter((row) => {
            const has =
                field === 'stack'
                    ? row.hasStack
                    : field === 'labs'
                      ? row.hasLabs
                      : field === 'pricing'
                        ? row.hasPricing
                        : true;
            return has === want;
        });
    }

    // Inclusive on both ends, YYYY-MM-DD, on the IPD's creation date.
    const startAt = startDate ? new Date(`${startDate}T00:00:00.000Z`) : null;
    const endAt = endDate ? new Date(`${endDate}T23:59:59.999Z`) : null;
    if (startAt && Number.isFinite(startAt.getTime())) {
        filteredIpds = filteredIpds.filter((row) => row.ipd.createdAt >= startAt);
    }
    if (endAt && Number.isFinite(endAt.getTime())) {
        filteredIpds = filteredIpds.filter((row) => row.ipd.createdAt <= endAt);
    }

    if (bloodWork === 'present') {
        filteredIpds = filteredIpds.filter((row) => row.hasBloodWork);
    } else if (bloodWork === 'absent') {
        filteredIpds = filteredIpds.filter((row) => !row.hasBloodWork);
    }

    if (cycle !== 'all') {
        const onCycle =
            cycle === 'first'
                ? (n: number) => n <= 1
                : cycle === 'repeat'
                  ? (n: number) => n > 1
                  : /^\d+$/.test(cycle)
                    ? (n: number) => n === parseInt(cycle, 10)
                    : null;
        if (onCycle) {
            filteredIpds = filteredIpds.filter(
                (row) => row.hasPaidOrder && onCycle(row.ipd.cycleNumber ?? 1),
            );
        }
    }

    // Sorted here rather than in Prisma because journey status, blood work and the cycle are
    // all derived above — the database cannot order by them. Everything is already in memory
    // for the same reason, so this costs nothing extra.
    const mul = dir === 'asc' ? 1 : -1;
    const by: Record<string, (row: (typeof filteredIpds)[number]) => number | string> = {
        name: (row) => (row.ipd.user.name ?? '').toLowerCase(),
        status: (row) => journeyStatusRank(row.journeyStatus),
        bloodWork: (row) => (row.hasBloodWork ? 1 : 0),
        cycle: (row) => row.ipd.cycleNumber ?? 1,
        version: (row) => row.ipd.version,
        paid: (row) => (row.hasPaidOrder ? 1 : 0),
        unread: (row) => (row.ipd.isOpened === false ? 1 : 0),
        updated: (row) => row.ipd.updatedAt.getTime(),
        created: (row) => row.ipd.createdAt.getTime(),
    };
    const keyFn = by[sort] ?? by.created;
    filteredIpds = [...filteredIpds].sort((a, b) => {
        const av = keyFn(a);
        const bv = keyFn(b);
        if (av === bv) {
            // Stable, predictable tiebreak so paging never shows the same row twice.
            return b.ipd.createdAt.getTime() - a.ipd.createdAt.getTime();
        }
        return (av < bv ? -1 : 1) * mul;
    });

    const total = filteredIpds.length;
    const pagedIpds = filteredIpds.slice(skip, skip + limit);

    const activeJobsByUserId = new Map(activeJobs.map(j => [j.userId, j]));
    const activeJobsByIpdId = new Map(activeJobs.filter(j => j.ipdId).map(j => [j.ipdId!, j]));

    return NextResponse.json({
        ipds: pagedIpds.map(({ ipd, adminApproval, journeyStatus, hasPaidOrder, hasBloodWork, bloodReportSource, doctorReleased }) => {
            const jobByIpd = activeJobsByIpdId.get(ipd.id);
            const jobByUser = activeJobsByUserId.get(ipd.userId);
            const job = jobByIpd ?? jobByUser ?? null;
            return {
                id: ipd.id,
                userId: ipd.userId,
                userName: ipd.user.name,
                userPhone: ipd.user.phoneNumber,
                version: ipd.version,
                cycleNumber: ipd.cycleNumber,
                state: ipd.state,
                journeyStatus,
                journeyStatusLabel: journeyStatusLabel(journeyStatus),
                hasPaidOrder,
                hasBloodWork,
                bloodReportSource,
                doctorReleased,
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

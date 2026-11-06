import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { deleteWaitlistPhoneSideEffectsTx } from '@/lib/waitlist/deleteWaitlistPhoneSideEffects';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import {
    deriveJourneyStatusForUser,
    journeyStatusLabel,
    journeyStatusRank,
    type JourneyStatus,
    JOURNEY_STATUSES,
} from '@/lib/journey/userJourneyStatus';
import { getQuestionnaireConfig } from '@/lib/settings/questionnaireConfig';
import {
    QUIZ_PROGRESS_QUESTION_ID,
    deriveStuckQuestionnairePage,
    formatStuckQuestionnairePage,
} from '@/lib/quiz/stuckQuestionnairePage';
import {
    ADMIN_STAGES,
    ADMIN_STAGE_LABELS,
    deriveAdminStage,
    recalibrationPhase,
    type AdminStage,
} from '@/lib/journey/adminStage';
import { RELEASED_IPD_STATES } from '@/lib/ipd/pickLatestReleasedIpd';
import { PAID_KIT_ORDER_STATUSES } from '@/lib/payment/foundersDiscount';

/**
 * A kit the money actually came in for. `kitOrders` only checks that a uvOrderId exists, which
 * a pending or failed order also has, so the cycle count has to be stricter than that or this
 * list disagrees with the dashboard about which month someone is on.
 */
const PAID_KIT = new Set<string>(PAID_KIT_ORDER_STATUSES);
const isPaidKit = (o: { uvOrderId: string | null; status: string }) =>
    o.uvOrderId != null && PAID_KIT.has(o.status);
import { getIstClock } from '@/lib/time/ist';

/**
 * The list filters and sorts on derived values — journey status, the renewal stage — so the
 * candidate set is assembled in memory before a page is cut from it.
 *
 * What it must not do is assemble that set out of whole IPD rows. `clinicalEvaluation` averages
 * 29 kB and journey status reads exactly one boolean out of it, so including the relation
 * pulled tens of megabytes per request to answer a yes/no question. Postgres answers it instead,
 * and the related rows come back as flat reads grouped here rather than as per-user subqueries.
 */
interface LatestIpdRow {
    userId: string;
    id: string;
    state: string;
    version: number;
    updatedAt: Date;
    cycleNumber: number;
    hasLabs: boolean;
    adminApproved: boolean;
}

interface BloodRow {
    userId: string;
    id: string;
    status: string;
    reportType: string;
    hasContent: boolean;
    createdAt: Date;
    updatedAt: Date;
}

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

    const { searchParams } = req.nextUrl;
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = parseInt(searchParams.get('limit') || '20', 10);
    // Prefer journeyStatus; keep ipdState as legacy alias
    const journeyStatusParam =
        searchParams.get('journeyStatus') || searchParams.get('ipdState') || '';
    const bloodStatus = searchParams.get('bloodStatus') || '';
    const orderStatus = searchParams.get('orderStatus') || '';
    const search = searchParams.get('search') || '';
    const startDate = searchParams.get('startDate') || '';
    const endDate = searchParams.get('endDate') || '';
    const stage = searchParams.get('stage') || '';
    const sort = searchParams.get('sort') || 'created';
    const dir: 'asc' | 'desc' = searchParams.get('dir') === 'asc' ? 'asc' : 'desc';
    // The rest of the filter surface. Each is '' or 'all' when off, so an absent param never
    // narrows anything and any combination is legal.
    const onboarded = searchParams.get('onboarded') || 'all';  // yes | no
    const quiz = searchParams.get('quiz') || 'all';            // yes | no
    const gender = searchParams.get('gender') || 'all';
    const unread = searchParams.get('unread') || 'all';        // unread | read
    const hasOrders = searchParams.get('hasOrders') || 'all';  // yes | no
    const stuck = searchParams.get('stuck') || 'all';          // yes | no
    const ageMin = parseInt(searchParams.get('ageMin') || '', 10);
    const ageMax = parseInt(searchParams.get('ageMax') || '', 10);

    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = search
        ? {
              OR: [
                  { name: { contains: search, mode: 'insensitive' as const } },
                  { phoneNumber: { contains: search } },
              ],
          }
        : {};
    if (bloodStatus) where.bloodReports = { some: { status: bloodStatus } };
    if (orderStatus) where.orders = { some: { status: orderStatus } };
    // These map straight onto User columns, so they go to the database rather than being
    // filtered out of a page that has already been fetched.
    if (onboarded !== 'all') where.hasCompletedOnboarding = onboarded === 'yes';
    if (quiz !== 'all') where.hasCompletedQuiz = quiz === 'yes';
    if (gender !== 'all') where.gender = gender;
    if (unread !== 'all') where.isOpened = unread === 'read';
    if (hasOrders !== 'all') where.orders = hasOrders === 'yes' ? { some: {} } : { none: {} };
    if (Number.isFinite(ageMin) || Number.isFinite(ageMax)) {
        where.age = {
            ...(Number.isFinite(ageMin) ? { gte: ageMin } : {}),
            ...(Number.isFinite(ageMax) ? { lte: ageMax } : {}),
        };
    }

    // Custom joined-date range (inclusive on both ends), YYYY-MM-DD.
    const createdAt: { gte?: Date; lte?: Date } = {};
    const startAt = startDate ? new Date(`${startDate}T00:00:00.000Z`) : null;
    const endAt = endDate ? new Date(`${endDate}T23:59:59.999Z`) : null;
    if (startAt && Number.isFinite(startAt.getTime())) createdAt.gte = startAt;
    if (endAt && Number.isFinite(endAt.getTime())) createdAt.lte = endAt;
    if (createdAt.gte || createdAt.lte) where.createdAt = createdAt;

    const [quizScreens, users] = await Promise.all([
        getQuestionnaireConfig(),
        prisma.user.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            select: {
                id: true,
                name: true,
                phoneNumber: true,
                age: true,
                gender: true,
                hasCompletedOnboarding: true,
                hasCompletedQuiz: true,
                isOpened: true,
                createdAt: true,
                updatedAt: true,
                day1StartDate: true,
            },
        }),
    ]);

    if (users.length === 0) {
        return NextResponse.json({ users: [], pagination: { total: 0, page, limit, pages: 0 } });
    }

    const userIds = users.map((u) => u.id);

    const [orderRows, bloodRows, latestIpds, progressRows, answeredRows, recalRows, skipRows, releasedCycleRows] =
        await Promise.all([
            prisma.order.findMany({
                where: { userId: { in: userIds } },
                orderBy: { createdAt: 'desc' },
                select: {
                    id: true, userId: true, status: true, amount: true,
                    createdAt: true, deliveryDate: true, uvOrderId: true,
                },
            }),
            // `results` and `textualExtract` are only ever tested for presence and can be large,
            // so Postgres reduces them to a boolean rather than shipping them.
            prisma.$queryRaw<BloodRow[]>(Prisma.sql`
                SELECT id, "userId", status, "reportType",
                       ("fileUrl" IS NOT NULL
                        OR results IS NOT NULL
                        OR COALESCE(btrim("textualExtract"), '') <> '') AS "hasContent",
                       "createdAt", "updatedAt"
                FROM "BloodReport"
                WHERE "userId" IN (${Prisma.join(userIds)})
                ORDER BY "createdAt" DESC
            `),
            prisma.$queryRaw<LatestIpdRow[]>(Prisma.sql`
                SELECT DISTINCT ON ("userId")
                    "userId", id, state, version, "updatedAt", "cycleNumber",
                    (labs IS NOT NULL AND labs <> '{}'::jsonb) AS "hasLabs",
                    COALESCE(("clinicalEvaluation"->>'adminApproved')::boolean, false) AS "adminApproved"
                FROM "IPD"
                WHERE "userId" IN (${Prisma.join(userIds)})
                ORDER BY "userId", version DESC
            `),
            prisma.quizResponse.findMany({
                where: { userId: { in: userIds }, section: 'lifestyle', questionId: QUIZ_PROGRESS_QUESTION_ID },
                select: { userId: true, answer: true },
            }),
            // One grouped scan instead of a correlated count per user.
            prisma.quizResponse.groupBy({
                by: ['userId'],
                where: {
                    userId: { in: userIds },
                    section: 'lifestyle',
                    NOT: { questionId: QUIZ_PROGRESS_QUESTION_ID },
                },
                _count: { _all: true },
            }),
            prisma.recalibration.findMany({
                where: { userId: { in: userIds } },
                select: { userId: true, cycleNumber: true, status: true },
            }),
            prisma.trackerSkip.findMany({
                where: { userId: { in: userIds } },
                select: { userId: true, dateKey: true },
            }),
            prisma.iPD.findMany({
                where: { userId: { in: userIds }, state: { in: RELEASED_IPD_STATES } },
                select: { userId: true, cycleNumber: true },
                distinct: ['userId', 'cycleNumber'],
            }),
        ]);

    const ordersByUser = new Map<string, typeof orderRows>();
    for (const o of orderRows) {
        const list = ordersByUser.get(o.userId);
        if (list) { if (list.length < 20) list.push(o); } else ordersByUser.set(o.userId, [o]);
    }
    const bloodByUser = new Map<string, BloodRow[]>();
    for (const b of bloodRows) {
        const list = bloodByUser.get(b.userId);
        if (list) { if (list.length < 5) list.push(b); } else bloodByUser.set(b.userId, [b]);
    }
    const ipdByUser = new Map(latestIpds.map((i) => [i.userId, i]));
    const progressByUser = new Map(progressRows.map((r) => [r.userId, r.answer]));
    const answeredByUser = new Map(answeredRows.map((r) => [r.userId, r._count._all]));
    const recalByKey = new Map(recalRows.map((r) => [`${r.userId}:${r.cycleNumber}`, r.status]));
    const skipsByUser = new Map<string, Set<string>>();
    for (const r of skipRows) {
        const set = skipsByUser.get(r.userId);
        if (set) set.add(r.dateKey);
        else skipsByUser.set(r.userId, new Set([r.dateKey]));
    }
    const releasedCycles = new Set(releasedCycleRows.map((r) => `${r.userId}:${r.cycleNumber}`));
    // One clock reading for the whole list, so no row can land on a different day than another.
    const todayKey = getIstClock().dateKey;

    const mapped = users.map((u) => {
        const latestIPD = ipdByUser.get(u.id) ?? null;
        const reports = bloodByUser.get(u.id) ?? [];
        const orders = ordersByUser.get(u.id) ?? [];
        const latestBlood = reports[0] ?? null;
        // hasBloodWorkPresent only tests these for presence, which Postgres already did.
        const journeyReports = reports.map((b) => ({
            status: b.status,
            reportType: b.reportType,
            fileUrl: b.hasContent ? 'present' : null,
            results: null,
            textualExtract: null,
            createdAt: b.createdAt,
            updatedAt: b.updatedAt,
        }));
        const journeyStatus = deriveJourneyStatusForUser({
            hasCompletedQuiz: u.hasCompletedQuiz,
            updatedAt: u.updatedAt,
            day1StartDate: u.day1StartDate,
            orders,
            bloodReports: journeyReports,
            ipd: latestIPD
                ? {
                      state: latestIPD.state,
                      updatedAt: latestIPD.updatedAt,
                      // Pre-extracted by Postgres; getAdminApproval reads only this one key.
                      clinicalEvaluation: { adminApproved: latestIPD.adminApproved },
                      labs: latestIPD.hasLabs ? { present: true } : null,
                  }
                : null,
        });

        // Ordered newest first by the query above, so [0] is the kit they are on.
        const paidKits = orders.filter(isPaidKit);
        const latestPaid = paidKits[0] ?? null;
        const recal = recalibrationPhase({
            paidKitCount: paidKits.length,
            day1StartDate: u.day1StartDate,
            latestPaidAt: latestPaid?.createdAt ?? null,
            latestDeliveredAt: latestPaid?.deliveryDate ?? null,
            skips: skipsByUser.get(u.id),
            recalStatus: recalByKey.get(`${u.id}:${paidKits.length + 1}`) ?? null,
            nextCycleReleased: releasedCycles.has(`${u.id}:${paidKits.length + 1}`),
            todayKey,
        });
        const adminStage = deriveAdminStage(journeyStatus, recal);

        const stuckQuestionnairePage = deriveStuckQuestionnairePage(
            u.hasCompletedQuiz,
            progressByUser.get(u.id),
            quizScreens,
            (answeredByUser.get(u.id) ?? 0) > 0,
        );

        return {
            id: u.id,
            name: u.name,
            phoneNumber: u.phoneNumber,
            age: u.age,
            gender: u.gender,
            hasCompletedOnboarding: u.hasCompletedOnboarding,
            hasCompletedQuiz: u.hasCompletedQuiz,
            isOpened: u.isOpened,
            createdAt: u.createdAt,
            journeyStatus,
            journeyStatusLabel: journeyStatusLabel(journeyStatus),
            adminStage,
            adminStageLabel: adminStage ? ADMIN_STAGE_LABELS[adminStage] : null,
            recalPhase: recal.phase,
            stuckQuestionnairePage,
            stuckQuestionnaireLabel: formatStuckQuestionnairePage(stuckQuestionnairePage),
            latestOrder: orders[0]
                ? {
                      id: orders[0].id,
                      status: orders[0].status,
                      amount: orders[0].amount,
                      createdAt: orders[0].createdAt,
                  }
                : null,
            latestBloodReport: latestBlood
                ? { id: latestBlood.id, status: latestBlood.status, reportType: latestBlood.reportType }
                : null,
            latestIPD: latestIPD
                ? { id: latestIPD.id, state: latestIPD.state, version: latestIPD.version }
                : null,
        };
    });

    const isJourneyFilter =
        journeyStatusParam &&
        (JOURNEY_STATUSES as readonly string[]).includes(journeyStatusParam);

    let filtered = isJourneyFilter
        ? mapped.filter((u) => u.journeyStatus === (journeyStatusParam as JourneyStatus))
        : mapped;

    if (stage && (ADMIN_STAGES as readonly string[]).includes(stage)) {
        filtered = filtered.filter((u) => u.adminStage === (stage as AdminStage));
    }

    // Derived above from the quiz responses, so it cannot be a Prisma where clause.
    if (stuck === 'yes') {
        filtered = filtered.filter((u) => u.stuckQuestionnairePage != null);
    } else if (stuck === 'no') {
        filtered = filtered.filter((u) => u.stuckQuestionnairePage == null);
    }

    // Sorted here, not in Prisma, because journey status and the latest order are derived from
    // the included rows above. The whole set is already in memory for the status filter, so
    // sorting it costs nothing extra and every column can be sorted the same way.
    const mul = dir === 'asc' ? 1 : -1;
    const by: Record<string, (u: (typeof filtered)[number]) => number | string> = {
        name: (u) => (u.name ?? '').toLowerCase(),
        status: (u) => journeyStatusRank(u.journeyStatus),
        // No order sorts last on a descending sort — "who ordered most recently" should not
        // open with a screen of people who never ordered.
        order: (u) => (u.latestOrder ? new Date(u.latestOrder.createdAt).getTime() : 0),
        amount: (u) => u.latestOrder?.amount ?? 0,
        created: (u) => new Date(u.createdAt).getTime(),
        age: (u) => u.age ?? 0,
        unread: (u) => (u.isOpened === false ? 1 : 0),
    };
    const keyFn = by[sort] ?? by.created;
    const sorted = [...filtered].sort((a, b) => {
        const av = keyFn(a);
        const bv = keyFn(b);
        if (av === bv) {
            // Stable, predictable tiebreak so paging never shows the same row twice.
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        return (av < bv ? -1 : 1) * mul;
    });

    const total = sorted.length;
    const pageUsers = sorted.slice(skip, skip + limit);

    return NextResponse.json({
        users: pageUsers,
        pagination: {
            total,
            page,
            limit,
            pages: Math.ceil(total / limit),
        },
    });
}

export async function DELETE(req: NextRequest) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;

    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = req.nextUrl.searchParams.get('id');
    if (!userId) {
        return NextResponse.json({ error: 'Missing user id' }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, phoneNumber: true },
    });

    if (!existing) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const deletedCounts = await prisma.$transaction(async (tx) => {
        const phoneCleanup = await deleteWaitlistPhoneSideEffectsTx(tx, existing.phoneNumber);

        const [deletedWaitlist, deletedAssessments, deletedConversations] = await Promise.all([
            tx.waitlistUser.deleteMany({
                where: { phoneNumber: existing.phoneNumber },
            }),
            tx.userAssessment.deleteMany({
                where: { userId: existing.id },
            }),
            tx.whatsAppConversation.deleteMany({
                where: { userId: existing.id },
            }),
        ]);

        // Delete the user last so FK cascades can remove tightly coupled rows.
        await tx.user.delete({
            where: { id: userId },
        });

        return {
            waitlist: deletedWaitlist.count,
            authOtps: phoneCleanup.authOtps,
            userAssessments: deletedAssessments.count,
            whatsAppConversations: phoneCleanup.whatsAppConversations + deletedConversations.count,
        };
    });

    return NextResponse.json({
        success: true,
        deletedUser: {
            id: existing.id,
            name: existing.name,
            phoneNumber: existing.phoneNumber,
        },
        deletedRecords: deletedCounts,
    });
}

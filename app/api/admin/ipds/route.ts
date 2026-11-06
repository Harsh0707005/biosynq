import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import {
    deriveJourneyStatusForUser,
    hasBloodWorkPresent,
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
import {
    ADMIN_STAGES,
    ADMIN_STAGE_LABELS,
    deriveAdminStage,
    recalibrationPhase,
    type AdminStage,
} from '@/lib/journey/adminStage';
import { RELEASED_IPD_STATES } from '@/lib/ipd/pickLatestReleasedIpd';
import { PAID_KIT_ORDER_STATUSES } from '@/lib/payment/foundersDiscount';
import { getIstClock } from '@/lib/time/ist';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

/**
 * The list is filtered and sorted on derived values — journey status, blood work, the cycle —
 * which the database cannot order by, so the candidate set has to be assembled in memory before
 * a page can be cut from it. That is fine; what was not fine was *what* it assembled.
 *
 * It used to load the latest full IPD row for every user: `clinicalEvaluation` alone averages
 * 29 kB and the table holds 30 MB of it, so a request for 20 rows pulled tens of megabytes out
 * of Postgres and parsed it into JS objects, then sent 1.4 MB of unread JSON to the browser.
 * It measured 2.1 s on the server with no network in the way.
 *
 * So this runs in two passes. The first pulls only the scalar columns plus the one JSON fact
 * that journey status depends on (`adminApproved`), which is all the filtering and sorting
 * needs. The second pass reads the heavier JSON facts — whether a stack exists, the body score
 * — for the twenty rows that are actually on the page.
 */

/** One row of the light first pass: everything needed to derive, filter and sort. */
interface IpdIndexRow {
    id: string;
    userId: string;
    version: number;
    state: string;
    reportType: string;
    isOpened: boolean;
    cycleNumber: number;
    foundersDiscount: boolean;
    createdAt: Date;
    updatedAt: Date;
    hasLabs: boolean;
    hasPricing: boolean;
    adminApproved: boolean;
    adminApprovedAt: string | null;
    adminApprovedBy: string | null;
    userName: string;
    userPhone: string;
    hasCompletedQuiz: boolean;
    day1StartDate: Date | null;
    userUpdatedAt: Date;
}

/** Second pass: the JSON facts behind the badges, read only for the rows being returned. */
interface IpdDetailRow {
    id: string;
    hasSections: boolean;
    hasStack: boolean;
    overallScore: string | null;
}

interface BloodRow {
    userId: string;
    status: string;
    reportType: string;
    hasContent: boolean;
    createdAt: Date;
    updatedAt: Date;
}

interface OrderRow {
    userId: string;
    status: string;
    createdAt: Date;
    deliveryDate: Date | null;
    uvOrderId: string | null;
}

/**
 * A kit the money actually came in for. `kitOrders` only checks that a uvOrderId exists, which
 * a pending or failed order also has, so the cycle count has to be stricter than that or admin
 * disagrees with the dashboard about which month someone is on.
 */
const PAID_KIT = new Set<string>(PAID_KIT_ORDER_STATUSES);
const isPaidKit = (o: { uvOrderId: string | null; status: string }) =>
    o.uvOrderId != null && PAID_KIT.has(o.status);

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
    // The ops stage vocabulary: journey status plus the two month-2 renewal stages it hides.
    const stage = searchParams.get('stage') || '';

    const skip = (page - 1) * limit;

    // ── Pass 1: the light index ───────────────────────────────────────────────
    // DISTINCT ON picks each user's highest version. The search runs here rather than as a
    // separate user lookup, so it narrows the set before anything else touches it.
    const searchSql = search
        ? Prisma.sql`WHERE u.name ILIKE ${`%${search}%`} OR u."phoneNumber" LIKE ${`%${search}%`}`
        : Prisma.empty;

    const indexRows = await prisma.$queryRaw<IpdIndexRow[]>(Prisma.sql`
        WITH latest AS (
            SELECT DISTINCT ON ("userId") id
            FROM "IPD"
            ORDER BY "userId", version DESC
        )
        SELECT
            i.id, i."userId", i.version, i.state, i."reportType", i."isOpened",
            i."cycleNumber", i."foundersDiscount", i."createdAt", i."updatedAt",
            (i.labs IS NOT NULL AND i.labs <> '{}'::jsonb) AS "hasLabs",
            (i.pricing IS NOT NULL) AS "hasPricing",
            COALESCE((i."clinicalEvaluation"->>'adminApproved')::boolean, false) AS "adminApproved",
            i."clinicalEvaluation"->>'adminApprovedAt' AS "adminApprovedAt",
            i."clinicalEvaluation"->>'adminApprovedBy' AS "adminApprovedBy",
            u.name AS "userName",
            u."phoneNumber" AS "userPhone",
            u."hasCompletedQuiz",
            u."day1StartDate",
            u."updatedAt" AS "userUpdatedAt"
        FROM "IPD" i
        JOIN latest l ON l.id = i.id
        JOIN "User" u ON u.id = i."userId"
        ${searchSql}
    `);

    if (indexRows.length === 0) {
        return NextResponse.json({ ipds: [], pagination: { total: 0, page, limit, pages: 0 } });
    }

    const userIds = indexRows.map((r) => r.userId);

    // Blood reports and orders are small tables, so they come back flat and are grouped here
    // instead of being re-queried per user. `results` and `textualExtract` are only ever tested
    // for presence, and can be large, so Postgres reduces them to a boolean.
    const [bloodRows, orderRows, activeJobs] = await Promise.all([
        prisma.$queryRaw<BloodRow[]>(Prisma.sql`
            SELECT "userId", status, "reportType",
                   ("fileUrl" IS NOT NULL
                    OR results IS NOT NULL
                    OR COALESCE(btrim("textualExtract"), '') <> '') AS "hasContent",
                   "createdAt", "updatedAt"
            FROM "BloodReport"
            WHERE "userId" IN (${Prisma.join(userIds)})
            ORDER BY "createdAt" DESC
        `),
        prisma.$queryRaw<OrderRow[]>(Prisma.sql`
            SELECT "userId", status, "createdAt", "deliveryDate", "uvOrderId"
            FROM "Order"
            WHERE "userId" IN (${Prisma.join(userIds)})
            ORDER BY "createdAt" DESC
        `),
        prisma.iPDGenerationJob.findMany({
            where: { status: { in: ['PENDING', 'PROCESSING'] } },
            select: { userId: true, ipdId: true, status: true, triggeredBy: true, startedAt: true },
        }),
    ]);

    // Everything the month-2 renewal stages need, as three flat reads instead of the five
    // queries per user `getRecalibrationState` would cost. All three tables are small — only
    // people with a paid kit and a started tracker can have a renewal at all.
    const [recalRows, skipRows, releasedCycleRows] = await Promise.all([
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

    const bloodByUser = new Map<string, BloodRow[]>();
    for (const b of bloodRows) {
        const list = bloodByUser.get(b.userId);
        if (list) { if (list.length < 5) list.push(b); } else bloodByUser.set(b.userId, [b]);
    }
    const ordersByUser = new Map<string, OrderRow[]>();
    for (const o of orderRows) {
        const list = ordersByUser.get(o.userId);
        if (list) { if (list.length < 20) list.push(o); } else ordersByUser.set(o.userId, [o]);
    }

    const enriched = indexRows.map((row) => {
        const reports = bloodByUser.get(row.userId) ?? [];
        const orders = ordersByUser.get(row.userId) ?? [];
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
        const hasBloodWork =
            hasBloodWorkPresent(journeyReports) || row.hasLabs;
        const latestActiveBlood = reports.find(
            (br) => !(br.reportType === 'thyrocare' && br.status === 'cancelled'),
        );
        // BloodReport.reportType: 'uploaded' = self-upload; 'thyrocare' = scheduled home collection
        const bloodReportSource: 'uploaded' | 'scheduled' | null =
            latestActiveBlood?.reportType === 'uploaded'
                ? 'uploaded'
                : latestActiveBlood?.reportType === 'thyrocare'
                  ? 'scheduled'
                  : null;
        const journeyStatus = deriveJourneyStatusForUser({
            hasCompletedQuiz: row.hasCompletedQuiz,
            updatedAt: row.userUpdatedAt,
            day1StartDate: row.day1StartDate,
            orders,
            bloodReports: journeyReports,
            ipd: {
                state: row.state,
                updatedAt: row.updatedAt,
                // Pre-extracted by Postgres; getAdminApproval only reads this one key.
                clinicalEvaluation: { adminApproved: row.adminApproved },
                labs: row.hasLabs ? { present: true } : null,
            },
        });
        // Ordered newest first by the query above, so [0] is the kit they are on.
        const paidKits = orders.filter(isPaidKit);
        const latestPaid = paidKits[0] ?? null;
        const recal = recalibrationPhase({
            paidKitCount: paidKits.length,
            day1StartDate: row.day1StartDate,
            latestPaidAt: latestPaid?.createdAt ?? null,
            latestDeliveredAt: latestPaid?.deliveryDate ?? null,
            skips: skipsByUser.get(row.userId),
            recalStatus: recalByKey.get(`${row.userId}:${paidKits.length + 1}`) ?? null,
            nextCycleReleased: releasedCycles.has(`${row.userId}:${paidKits.length + 1}`),
            todayKey,
        });
        return {
            row,
            journeyStatus,
            adminStage: deriveAdminStage(journeyStatus, recal),
            recalPhase: recal.phase,
            hasPaidOrder: paidKits.length > 0,
            hasBloodWork,
            bloodReportSource,
            // Mirrors what the admin table shows in the "Doctor access" column.
            doctorReleased: row.state === 'DOCTOR_APPROVED' || row.adminApproved,
        };
    });

    // ── Filtering ─────────────────────────────────────────────────────────────
    const isJourneyFilter = stateFilter && (JOURNEY_STATUSES as readonly string[]).includes(stateFilter);
    let filtered = isJourneyFilter
        ? enriched.filter((r) => r.journeyStatus === (stateFilter as JourneyStatus))
        : stateFilter
          ? // Legacy raw IPD.state filter (if someone still passes DATA_CAPTURED etc.)
            enriched.filter((r) => r.row.state === stateFilter)
          : enriched;

    if (stage && (ADMIN_STAGES as readonly string[]).includes(stage)) {
        filtered = filtered.filter((r) => r.adminStage === (stage as AdminStage));
    }

    if (tab === 'admin_approval') {
        filtered = filtered.filter((r) => r.journeyStatus === 'IPD_GENERATED');
    } else if (tab === 'available_to_release') {
        filtered = filtered.filter((r) => r.journeyStatus === 'DOCTOR_APPROVED');
    } else if (tab === 'released' || tab === 'release') {
        filtered = filtered.filter((r) => isJourneyReleasedToUser(r.journeyStatus));
    }

    if (paid === 'yes') filtered = filtered.filter((r) => r.hasPaidOrder);
    else if (paid === 'no') filtered = filtered.filter((r) => !r.hasPaidOrder);

    if (bloodSource === 'none') {
        filtered = filtered.filter((r) => r.bloodReportSource == null);
    } else if (bloodSource === 'uploaded' || bloodSource === 'scheduled') {
        filtered = filtered.filter((r) => r.bloodReportSource === bloodSource);
    }

    if (doctor === 'released') filtered = filtered.filter((r) => r.doctorReleased);
    else if (doctor === 'pending') filtered = filtered.filter((r) => !r.doctorReleased);

    if (unread === 'unread') filtered = filtered.filter((r) => r.row.isOpened === false);
    else if (unread === 'read') filtered = filtered.filter((r) => r.row.isOpened !== false);

    if (founders === 'yes') filtered = filtered.filter((r) => r.row.foundersDiscount);
    else if (founders === 'no') filtered = filtered.filter((r) => !r.row.foundersDiscount);

    if (reportType !== 'all') filtered = filtered.filter((r) => r.row.reportType === reportType);

    // `stack` lives in the JSON that pass 1 deliberately does not read, so filtering on it is
    // the one case that needs a targeted lookup before the page is cut.
    if (dataPresent === 'stack' || dataPresent === 'no_stack') {
        const want = dataPresent === 'stack';
        const withStack = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
            SELECT id FROM "IPD"
            WHERE id IN (${Prisma.join(filtered.map((r) => r.row.id))})
              AND COALESCE(jsonb_array_length("clinicalEvaluation"->'stack'->'mandatory'), 0) > 0
        `);
        const ids = new Set(withStack.map((r) => r.id));
        filtered = filtered.filter((r) => ids.has(r.row.id) === want);
    } else if (dataPresent === 'labs' || dataPresent === 'no_labs') {
        const want = dataPresent === 'labs';
        filtered = filtered.filter((r) => r.row.hasLabs === want);
    } else if (dataPresent === 'pricing' || dataPresent === 'no_pricing') {
        const want = dataPresent === 'pricing';
        filtered = filtered.filter((r) => r.row.hasPricing === want);
    }

    // Inclusive on both ends, YYYY-MM-DD, on the IPD's creation date.
    const startAt = startDate ? new Date(`${startDate}T00:00:00.000Z`) : null;
    const endAt = endDate ? new Date(`${endDate}T23:59:59.999Z`) : null;
    if (startAt && Number.isFinite(startAt.getTime())) {
        filtered = filtered.filter((r) => r.row.createdAt >= startAt);
    }
    if (endAt && Number.isFinite(endAt.getTime())) {
        filtered = filtered.filter((r) => r.row.createdAt <= endAt);
    }

    if (bloodWork === 'present') filtered = filtered.filter((r) => r.hasBloodWork);
    else if (bloodWork === 'absent') filtered = filtered.filter((r) => !r.hasBloodWork);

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
            filtered = filtered.filter((r) => r.hasPaidOrder && onCycle(r.row.cycleNumber ?? 1));
        }
    }

    // ── Sorting ───────────────────────────────────────────────────────────────
    // In memory because journey status, blood work and the cycle are all derived above and the
    // database cannot order by them.
    const mul = dir === 'asc' ? 1 : -1;
    const by: Record<string, (r: (typeof filtered)[number]) => number | string> = {
        name: (r) => (r.row.userName ?? '').toLowerCase(),
        status: (r) => journeyStatusRank(r.journeyStatus),
        bloodWork: (r) => (r.hasBloodWork ? 1 : 0),
        cycle: (r) => r.row.cycleNumber ?? 1,
        version: (r) => r.row.version,
        paid: (r) => (r.hasPaidOrder ? 1 : 0),
        unread: (r) => (r.row.isOpened === false ? 1 : 0),
        updated: (r) => r.row.updatedAt.getTime(),
        created: (r) => r.row.createdAt.getTime(),
    };
    const keyFn = by[sort] ?? by.created;
    filtered = [...filtered].sort((a, b) => {
        const av = keyFn(a);
        const bv = keyFn(b);
        if (av === bv) {
            // Stable, predictable tiebreak so paging never shows the same row twice.
            return b.row.createdAt.getTime() - a.row.createdAt.getTime();
        }
        return (av < bv ? -1 : 1) * mul;
    });

    const total = filtered.length;
    const paged = filtered.slice(skip, skip + limit);

    // ── Pass 2: the JSON facts behind the badges, for this page only ──────────
    const detailById = new Map<string, IpdDetailRow>();
    if (paged.length > 0) {
        const details = await prisma.$queryRaw<IpdDetailRow[]>(Prisma.sql`
            SELECT id,
                COALESCE(jsonb_array_length("clinicalEvaluation"->'ipdSections'), 0) > 0 AS "hasSections",
                COALESCE(jsonb_array_length("clinicalEvaluation"->'stack'->'mandatory'), 0) > 0 AS "hasStack",
                COALESCE(
                    "bodyScores"->>'overallScore',
                    "bodyScores"->>'bodyScore',
                    "bodyScores"->>'overall'
                ) AS "overallScore"
            FROM "IPD"
            WHERE id IN (${Prisma.join(paged.map((r) => r.row.id))})
        `);
        for (const d of details) detailById.set(d.id, d);
    }

    const activeJobsByUserId = new Map(activeJobs.map((j) => [j.userId, j]));
    const activeJobsByIpdId = new Map(activeJobs.filter((j) => j.ipdId).map((j) => [j.ipdId!, j]));

    return NextResponse.json({
        ipds: paged.map(({ row, journeyStatus, adminStage, recalPhase, hasPaidOrder, hasBloodWork, bloodReportSource, doctorReleased }) => {
            const job = activeJobsByIpdId.get(row.id) ?? activeJobsByUserId.get(row.userId) ?? null;
            const detail = detailById.get(row.id);
            const score = detail?.overallScore != null ? Number(detail.overallScore) : null;
            return {
                id: row.id,
                userId: row.userId,
                userName: row.userName,
                userPhone: row.userPhone,
                version: row.version,
                cycleNumber: row.cycleNumber,
                state: row.state,
                journeyStatus,
                journeyStatusLabel: journeyStatusLabel(journeyStatus),
                adminStage,
                adminStageLabel: adminStage ? ADMIN_STAGE_LABELS[adminStage] : null,
                recalPhase,
                hasPaidOrder,
                hasBloodWork,
                bloodReportSource,
                doctorReleased,
                foundersDiscount: row.foundersDiscount,
                reportType: row.reportType,
                isOpened: row.isOpened,
                createdAt: row.createdAt,
                updatedAt: row.updatedAt,
                adminApproved: row.adminApproved,
                adminApprovedAt: row.adminApprovedAt,
                adminApprovedBy: row.adminApprovedBy,
                // The list only ever showed presence badges and the headline score. It used to
                // ship every JSON blob to compute them in the browser — 1.4 MB for 20 rows, of
                // which questionnaire, secondaryQuestionnaire and nutrientPlan were never read
                // at all. Postgres answers the same questions in a few bytes.
                hasSections: detail?.hasSections ?? false,
                hasStack: detail?.hasStack ?? false,
                hasLabs: row.hasLabs,
                hasPricing: row.hasPricing,
                overallScore: Number.isFinite(score) ? score : null,
                generationJob: job
                    ? { status: job.status, triggeredBy: job.triggeredBy, startedAt: job.startedAt }
                    : null,
            };
        }),
        pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    });
}

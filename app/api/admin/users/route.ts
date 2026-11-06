import { NextRequest, NextResponse } from 'next/server';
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
            include: {
                orders: {
                    orderBy: { createdAt: 'desc' },
                    take: 20,
                    select: { id: true, status: true, amount: true, createdAt: true, uvOrderId: true },
                },
                bloodReports: {
                    orderBy: { createdAt: 'desc' },
                    take: 5,
                    select: {
                        id: true,
                        status: true,
                        reportType: true,
                        fileUrl: true,
                        results: true,
                        textualExtract: true,
                        createdAt: true,
                        updatedAt: true,
                    },
                },
                ipds: {
                    orderBy: { version: 'desc' },
                    take: 1,
                    select: {
                        id: true,
                        state: true,
                        version: true,
                        clinicalEvaluation: true,
                        labs: true,
                        updatedAt: true,
                    },
                },
                quizResponses: {
                    where: {
                        section: 'lifestyle',
                        questionId: QUIZ_PROGRESS_QUESTION_ID,
                    },
                    take: 1,
                    select: { answer: true },
                },
                _count: {
                    select: {
                        quizResponses: {
                            where: {
                                section: 'lifestyle',
                                NOT: { questionId: QUIZ_PROGRESS_QUESTION_ID },
                            },
                        },
                    },
                },
            },
        }),
    ]);

    const mapped = users.map((u) => {
        const latestIPD = u.ipds[0] || null;
        const latestBlood = u.bloodReports[0] || null;
        const journeyStatus = deriveJourneyStatusForUser({
            hasCompletedQuiz: u.hasCompletedQuiz,
            updatedAt: u.updatedAt,
            day1StartDate: u.day1StartDate,
            orders: u.orders,
            bloodReports: u.bloodReports,
            ipd: latestIPD,
        });

        const stuckQuestionnairePage = deriveStuckQuestionnairePage(
            u.hasCompletedQuiz,
            u.quizResponses[0]?.answer,
            quizScreens,
            u._count.quizResponses > 0,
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
            stuckQuestionnairePage,
            stuckQuestionnaireLabel: formatStuckQuestionnairePage(stuckQuestionnairePage),
            latestOrder: u.orders[0]
                ? {
                      id: u.orders[0].id,
                      status: u.orders[0].status,
                      amount: u.orders[0].amount,
                      createdAt: u.orders[0].createdAt,
                  }
                : null,
            latestBloodReport: latestBlood,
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

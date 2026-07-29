import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { enrichQuestionnaireSnapshot } from '@/lib/quiz/questionnaireProfile';
import { getAdminApproval } from '@/lib/ipd/adminApproval';
import { resolveStoredFileUrls } from '@/lib/storage/resolveFileUrl';
import { resolveStackPricingFromExcel } from '@/lib/pricing/resolveStackPricing';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { fetchGenerationFileRefsMap } from '@/lib/ipd/generationFileRefsDb';
import {
    deriveJourneyStatus,
    journeyStatusLabel,
} from '@/lib/journey/userJourneyStatus';
import {
    IPD_GENERATION_TIMEOUT_MINUTES,
    IPD_GENERATION_TIMEOUT_MS,
} from '@/lib/ipd/generationJobConfig';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { markEntityOpened } from '@/lib/admin/markOpened';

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

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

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

    const { id } = await params;
    const ipd = await prisma.iPD.findUnique({
        where: { id },
        include: {
            user: {
                select: {
                    id: true,
                    name: true,
                    age: true,
                    gender: true,
                    phoneNumber: true,
                    hasCompletedQuiz: true,
                    day1StartDate: true,
                    updatedAt: true,
                    questionnaireResponse: { select: { responses: true } },
                    orders: {
                        orderBy: { createdAt: 'desc' },
                        take: 20,
                        select: { status: true, createdAt: true, uvOrderId: true },
                    },
                },
            },
        },
    });

    if (!ipd) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    // Viewing IPD detail marks it opened for sidebar unread badges (idempotent).
    await markEntityOpened('ipd', id);

    await ensureSkuMasterLoaded();

    const adminApproval = getAdminApproval(ipd.clinicalEvaluation);
    const ce = ipd.clinicalEvaluation as Record<string, unknown> | null;
    const stack = ce?.stack as { mandatory?: unknown[]; optional?: unknown[] } | undefined;
    const resolvedPricing = await resolveStackPricingFromExcel(
        stack
            ? { mandatory: stack.mandatory ?? [], optional: stack.optional ?? [] }
            : null,
        (ipd.pricing ?? null) as Record<string, unknown> | null,
    );
    const severityIndices = (ce?.severityIndices ?? (ipd.bodyScores as Record<string, unknown> | null)?.severityIndices) as
        | Record<string, number>
        | undefined;
    const enrichedQuestionnaire = enrichQuestionnaireSnapshot(ipd.questionnaire, {
        secondaryQuestionnaire: ipd.secondaryQuestionnaire,
        severityIndices: severityIndices ?? null,
        questionnaireResponse: ipd.user.questionnaireResponse?.responses,
    });

    const [changeLogs, bloodReports, activeJob, recentJob, allVersions] = await Promise.all([
        prisma.iPDChangeLog.findMany({
            where: {
                ipd: {
                    userId: ipd.userId,
                },
            },
            orderBy: { createdAt: 'desc' },
            take: 100,
        }),
        prisma.bloodReport.findMany({
            where: { userId: ipd.userId },
            orderBy: { createdAt: 'desc' },
            take: 15,
            select: {
                id: true,
                reportType: true,
                fileUrl: true,
                status: true,
                results: true,
                createdAt: true,
                updatedAt: true,
            },
        }),
        prisma.iPDGenerationJob.findFirst({
            where: { userId: ipd.userId, status: { in: ['PENDING', 'PROCESSING'] } },
            orderBy: { startedAt: 'desc' },
        }),
        prisma.iPDGenerationJob.findFirst({
            where: { userId: ipd.userId, status: { in: ['FAILED', 'DONE'] } },
            orderBy: { startedAt: 'desc' },
        }),
        prisma.iPD.findMany({
            where: { userId: ipd.userId },
            orderBy: { version: 'desc' },
            select: {
                id: true,
                version: true,
                state: true,
                reportType: true,
                createdAt: true,
                clinicalEvaluation: true,
            },
        }),
    ]);

    const fileRefsMap = await fetchGenerationFileRefsMap([
        ipd.id,
        ...allVersions.map((v) => v.id),
    ]);

    const versions = allVersions.map(v => {
        const ce = v.clinicalEvaluation as Record<string, unknown> | null;
        const sections = Array.isArray(ce?.ipdSections) ? (ce.ipdSections as unknown[]).length : 0;
        const generationFileRefs = fileRefsMap.get(v.id) ?? null;
        return {
            id: v.id,
            version: v.version,
            state: v.state,
            reportType: v.reportType,
            createdAt: v.createdAt,
            sectionCount: sections,
            ...(generationFileRefs != null ? { generationFileRefs } : {}),
        };
    });

    const latestBlood = bloodReports[0] ?? null;
    const kitOrders = ipd.user.orders.filter(
        (o) => o.uvOrderId != null || !['pending', 'failed', 'created'].includes(o.status),
    );
    const lastActivityAt = maxDate(
        ipd.user.updatedAt,
        ipd.updatedAt,
        latestBlood?.updatedAt,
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

    return NextResponse.json({
        id: ipd.id,
        userId: ipd.userId,
        userName: ipd.user.name,
        userAge: ipd.user.age,
        userGender: ipd.user.gender,
        userPhone: ipd.user.phoneNumber,
        version: ipd.version,
        state: ipd.state,
        journeyStatus,
        journeyStatusLabel: journeyStatusLabel(journeyStatus),
        reportType: ipd.reportType,
        createdAt: ipd.createdAt,
        updatedAt: ipd.updatedAt,
        questionnaire: enrichedQuestionnaire,
        secondaryQuestionnaire: ipd.secondaryQuestionnaire,
        labs: ipd.labs,
        bodyScores: ipd.bodyScores,
        clinicalEvaluation: ipd.clinicalEvaluation,
        ...adminApproval,
        nutrientPlan: ipd.nutrientPlan,
        pricing: resolvedPricing ?? ipd.pricing,
        rulebookVersions: ipd.rulebookVersions,
        ...(fileRefsMap.has(ipd.id) ? { generationFileRefs: fileRefsMap.get(ipd.id) } : {}),
        changeLogs,
        bloodReports: await resolveStoredFileUrls(bloodReports),
        versions,
        generationJob: activeJob
            ? {
                jobId: activeJob.id,
                status: activeJob.status,
                triggeredBy: activeJob.triggeredBy,
                startedAt: activeJob.startedAt,
                error: activeJob.error,
            }
            : recentJob
              ? {
                  jobId: recentJob.id,
                  status: recentJob.status,
                  triggeredBy: recentJob.triggeredBy,
                  startedAt: recentJob.startedAt,
                  completedAt: recentJob.completedAt,
                  error: recentJob.error,
              }
              : null,
    });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const body = await req.json() as { pricingOverride?: Record<string, unknown> };

    if (!('pricingOverride' in body)) {
        return NextResponse.json({ error: 'pricingOverride field required' }, { status: 400 });
    }

    const ipd = await prisma.iPD.findUnique({ where: { id }, select: { pricing: true } });
    if (!ipd) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const currentPricing = (ipd.pricing as Record<string, unknown> | null) ?? {};
    const updatedPricing = body.pricingOverride && Object.keys(body.pricingOverride).length > 0
        ? { ...currentPricing, _adminOverride: body.pricingOverride }
        : (() => { const { _adminOverride: _, ...rest } = currentPricing; return rest; })();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await prisma.iPD.update({ where: { id }, data: { pricing: updatedPricing as any } });
    return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAuthenticatedDoctor } from '@/lib/auth/doctorSession';
import { enrichQuestionnaireSnapshot } from '@/lib/quiz/questionnaireProfile';
import { assertDoctorCanAccessIpd, getAdminApproval } from '@/lib/ipd/adminApproval';
import { resolveStoredFileUrls } from '@/lib/storage/resolveFileUrl';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const doctor = await getAuthenticatedDoctor();
    if (!doctor) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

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
                    questionnaireResponse: { select: { responses: true } },
                },
            },
        },
    });

    if (!ipd) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const access = assertDoctorCanAccessIpd(ipd);
    if (!access.ok) {
        return NextResponse.json({ error: access.error }, { status: access.status });
    }

    // Fetch latest UserAssessment — has the deterministic preliminary scoring
    const assessment = await prisma.userAssessment.findFirst({
        where: { userId: ipd.userId },
        orderBy: { createdAt: 'desc' },
        select: {
            id: true,
            answersJson: true,
            severityIndices: true,
            domainScores: true,
            bodyScore: true,
            deficiencies: true,
            planCategories: true,
            preliminaryLlmPack: true,
            createdAt: true,
        },
    });

    // Fetch latest blood report results (for merged labs snapshot)
    // Every completed report, merged oldest to newest so a newer reading of a marker wins: a person
    // can have a home collection and reports of their own, and the doctor reads them together.
    const completedReports = await prisma.bloodReport.findMany({
        where: { userId: ipd.userId, status: { in: ['completed', 'analyzed'] } },
        orderBy: { createdAt: 'asc' },
        select: { id: true, results: true, reportType: true, completedAt: true },
    });
    const mergedResults = completedReports.reduce<Record<string, unknown> | null>((acc, r) => {
        const own = r.results && typeof r.results === 'object' && !Array.isArray(r.results)
            ? (r.results as Record<string, unknown>)
            : null;
        return own ? { ...(acc ?? {}), ...own } : acc;
    }, null);
    const bloodReport = completedReports.length
        ? { ...completedReports[completedReports.length - 1], results: mergedResults }
        : null;

    const bloodReports = await prisma.bloodReport.findMany({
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
    });

    const ce = (ipd.clinicalEvaluation ?? {}) as Record<string, unknown>;

    const doctorReportOverrides = ce.doctorReportOverrides ?? null;

    const severityIndices = (ce.severityIndices ??
        (ipd.bodyScores as Record<string, unknown> | null)?.severityIndices ??
        assessment?.severityIndices ??
        {}) as Record<string, number>;

    const enrichedQuestionnaire = enrichQuestionnaireSnapshot(ipd.questionnaire, {
        secondaryQuestionnaire: ipd.secondaryQuestionnaire,
        severityIndices,
        questionnaireResponse: ipd.user.questionnaireResponse?.responses,
    });

    // Fetch change logs
    const changeLogs = await prisma.iPDChangeLog.findMany({
        where: { ipdId: id },
        orderBy: { createdAt: 'desc' },
        take: 50,
    });

    return NextResponse.json({
        id: ipd.id,
        userId: ipd.userId,
        userName: ipd.user.name,
        userAge: ipd.user.age,
        userGender: ipd.user.gender,
        version: ipd.version,
        state: ipd.state,
        reportType: ipd.reportType,
        createdAt: ipd.createdAt,
        updatedAt: ipd.updatedAt,

        // IPD sections (LLM-generated via regenerate)
        ipdSections: ce.ipdSections ?? [],
        ipdMetadata: ce.ipdMetadata ?? null,

        // Clinical data — prefer stored-in-clinicalEval (put there by regenerate), fallback to bodyScores field
        bodyScores: ipd.bodyScores,
        labs: bloodReport?.results ?? ipd.labs,

        // Preliminary assessment — from clinicalEval (stored by regenerate) OR directly from UserAssessment
        deficiencies: ce.deficiencies ?? assessment?.deficiencies ?? [],
        planCategories: ce.planCategories ?? assessment?.planCategories ?? [],
        severityIndices,
        domainScores: ce.domainScores ?? assessment?.domainScores ?? {},
        bodyScore: ce.bodyScore ?? assessment?.bodyScore ?? null,
        preliminaryLlmPack: ce.preliminaryLlmPack ?? assessment?.preliminaryLlmPack ?? null,

        // Supplement plan (no pricing — doctor must not see commercial data)
        nutrientPlan: ipd.nutrientPlan,
        recommendedNutrients: ce.recommendedNutrients ?? [],
        stack: ce.stack ?? null,

        // Admin release gate
        ...getAdminApproval(ce),

        // Doctor action state
        doctorApproved: ce.doctorApproved ?? false,
        doctorApprovedAt: ce.doctorApprovedAt ?? null,
        doctorNote: ce.doctorNote ?? null,
        escalationPending: ipd.state === 'ESCALATION_PENDING' || ce.escalationPending === true,

        // Questionnaire (for drug interaction check)
        questionnaire: enrichedQuestionnaire,
        secondaryQuestionnaire: ipd.secondaryQuestionnaire,

        doctorReportOverrides,

        bloodReports: await resolveStoredFileUrls(bloodReports),

        // Audit logs
        changeLogs,
    });
}

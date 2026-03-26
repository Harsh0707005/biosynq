import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';

const DOCTOR_PASSWORD = process.env.DOCTOR_PASSWORD || 'uveraa-doctor-2024';
const COOKIE_NAME = 'doctor_session';

function isDoctorAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(DOCTOR_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isDoctorAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const ipd = await prisma.iPD.findUnique({
        where: { id },
        include: {
            user: { select: { id: true, name: true, age: true, gender: true } },
        },
    });

    if (!ipd) return NextResponse.json({ error: 'Not found' }, { status: 404 });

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

    // Fetch latest blood report results
    const bloodReport = await prisma.bloodReport.findFirst({
        where: { userId: ipd.userId, status: { in: ['completed', 'analyzed'] } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, results: true, reportType: true, completedAt: true },
    });

    const ce = (ipd.clinicalEvaluation ?? {}) as Record<string, unknown>;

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
        severityIndices: ce.severityIndices ?? (ipd.bodyScores as Record<string, unknown> | null)?.severityIndices ?? assessment?.severityIndices ?? {},
        domainScores: ce.domainScores ?? assessment?.domainScores ?? {},
        bodyScore: ce.bodyScore ?? assessment?.bodyScore ?? null,
        preliminaryLlmPack: ce.preliminaryLlmPack ?? assessment?.preliminaryLlmPack ?? null,

        // Supplement plan (no pricing — doctor must not see commercial data)
        nutrientPlan: ipd.nutrientPlan,
        recommendedNutrients: ce.recommendedNutrients ?? [],
        stack: ce.stack ?? null,

        // Doctor action state
        doctorApproved: ce.doctorApproved ?? false,
        doctorApprovedAt: ce.doctorApprovedAt ?? null,
        doctorNote: ce.doctorNote ?? null,

        // Questionnaire (for drug interaction check)
        questionnaire: ipd.questionnaire,

        // Audit logs
        changeLogs,
    });
}

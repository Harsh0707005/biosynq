import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const ipd = await prisma.iPD.findUnique({
        where: { id },
        include: { user: { select: { id: true, name: true, age: true, gender: true, phoneNumber: true } } },
    });

    if (!ipd) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const [changeLogs, bloodReports, activeJob] = await Promise.all([
        prisma.iPDChangeLog.findMany({
            where: { ipdId: id },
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
    ]);

    return NextResponse.json({
        id: ipd.id,
        userId: ipd.userId,
        userName: ipd.user.name,
        userAge: ipd.user.age,
        userGender: ipd.user.gender,
        userPhone: ipd.user.phoneNumber,
        version: ipd.version,
        state: ipd.state,
        reportType: ipd.reportType,
        createdAt: ipd.createdAt,
        updatedAt: ipd.updatedAt,
        questionnaire: ipd.questionnaire,
        secondaryQuestionnaire: ipd.secondaryQuestionnaire,
        labs: ipd.labs,
        bodyScores: ipd.bodyScores,
        clinicalEvaluation: ipd.clinicalEvaluation,
        nutrientPlan: ipd.nutrientPlan,
        pricing: ipd.pricing,
        rulebookVersions: ipd.rulebookVersions,
        changeLogs,
        bloodReports,
        generationJob: activeJob
            ? { jobId: activeJob.id, status: activeJob.status, triggeredBy: activeJob.triggeredBy, startedAt: activeJob.startedAt }
            : null,
    });
}

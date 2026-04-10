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

export async function GET(req: NextRequest) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = req.nextUrl;
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = parseInt(searchParams.get('limit') || '20', 10);
    const stateFilter = searchParams.get('state') || '';
    const search = searchParams.get('search') || '';

    const skip = (page - 1) * limit;

    const userWhere = search
        ? { OR: [{ name: { contains: search, mode: 'insensitive' as const } }, { phoneNumber: { contains: search } }] }
        : {};

    const where: Record<string, unknown> = {};
    if (stateFilter) where.state = stateFilter;
    if (search) where.user = { is: userWhere };

    const [ipds, total, activeJobs] = await Promise.all([
        prisma.iPD.findMany({
            where,
            skip,
            take: limit,
            orderBy: { createdAt: 'desc' },
            include: {
                user: { select: { id: true, name: true, phoneNumber: true } },
            },
        }),
        prisma.iPD.count({ where }),
        prisma.iPDGenerationJob.findMany({
            where: { status: { in: ['PENDING', 'PROCESSING'] } },
            select: { userId: true, ipdId: true, status: true, triggeredBy: true, startedAt: true },
        }),
    ]);

    const activeJobsByUserId = new Map(activeJobs.map(j => [j.userId, j]));
    const activeJobsByIpdId = new Map(activeJobs.filter(j => j.ipdId).map(j => [j.ipdId!, j]));

    return NextResponse.json({
        ipds: ipds.map((ipd) => {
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
                generationJob: job
                    ? { status: job.status, triggeredBy: job.triggeredBy, startedAt: job.startedAt }
                    : null,
            };
        }),
        pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    });
}

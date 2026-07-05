import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { generateAndStoreUserReport } from '@/lib/ipd/generateAndStoreUserReport';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

async function getIpdUserId(id: string): Promise<string | null> {
    const ipd = await prisma.iPD.findUnique({ where: { id }, select: { userId: true } });
    return ipd?.userId ?? null;
}

async function upsertJobStatus(userId: string, status: 'PROCESSING' | 'FAILED', error?: string) {
    const existing = await prisma.healthReport.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { id: true, nutrientPlan: true },
    });

    const currentNp = (existing?.nutrientPlan as Record<string, any>) ?? {};
    const updatedNp = {
        ...currentNp,
        userReportJob: {
            status,
            startedAt: new Date().toISOString(),
            ...(error ? { error } : {}),
        },
    };

    if (existing) {
        await prisma.healthReport.update({
            where: { id: existing.id },
            data: { nutrientPlan: updatedNp },
        });
    } else {
        await prisma.healthReport.create({
            data: { userId, reportType: 'final', nutrientPlan: updatedNp },
        });
    }
}

async function runUserReportBackground(userId: string) {
    try {
        const result = await generateAndStoreUserReport(userId, { skipStateFilter: true });
        if (!result.ok) {
            await upsertJobStatus(userId, 'FAILED', result.reason ?? 'Generation failed');
        }
        // On success: generateAndStoreUserReport writes { userReport: {...} } which replaces
        // nutrientPlan entirely — userReportJob disappears, signalling completion to GET.
    } catch (err) {
        console.error('[UserReport] background generation error:', err);
        await upsertJobStatus(userId, 'FAILED', String(err));
    }
}

// GET — fetch stored HTML + job status (used for initial load and polling)
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const userId = await getIpdUserId(id);
    if (!userId) return NextResponse.json({ error: 'IPD not found' }, { status: 404 });

    const report = await prisma.healthReport.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { nutrientPlan: true },
    });

    const np = report?.nutrientPlan as Record<string, any> | null;
    let htmlContent = np?.userReport?.htmlContent as string | undefined;
    const templateVersion = np?.userReport?.templateVersion as number | undefined;
    const job = np?.userReportJob as { status: string; startedAt?: string; error?: string } | undefined;

    if (htmlContent && (templateVersion ?? 1) < 4) htmlContent = undefined;

    if (htmlContent) {
        return NextResponse.json({ htmlContent, job: job?.status === 'PROCESSING' ? job : null });
    }

    if (job?.status === 'PROCESSING') {
        return NextResponse.json({ htmlContent: null, job: { status: 'PROCESSING', startedAt: job.startedAt } });
    }

    if (job?.status === 'FAILED') {
        return NextResponse.json({ htmlContent: null, job: { status: 'FAILED', error: job.error } });
    }

    return NextResponse.json({ error: 'No user health report generated yet' }, { status: 404 });
}

// DELETE — cancel an in-progress generation (marks job as failed in DB so polling stops)
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const userId = await getIpdUserId(id);
    if (!userId) return NextResponse.json({ error: 'IPD not found' }, { status: 404 });

    await upsertJobStatus(userId, 'FAILED', 'Cancelled by admin');
    return NextResponse.json({ cancelled: true });
}

// POST — kick off background generation and return immediately
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const userId = await getIpdUserId(id);
    if (!userId) return NextResponse.json({ error: 'IPD not found' }, { status: 404 });

    await upsertJobStatus(userId, 'PROCESSING');

    void runUserReportBackground(userId);

    return NextResponse.json({ started: true });
}

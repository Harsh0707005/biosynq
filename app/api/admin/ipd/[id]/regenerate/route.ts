import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { abortIPDJob, enqueueIPDJob, enqueueAndDispatch, dispatchIPDJob } from '@/lib/ipd/worker';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;

    let provider: 'openai' | 'claude' = 'openai';
    try {
        const body = await req.json();
        if (body?.provider === 'claude') provider = 'claude';
    } catch {
        // no body — default to openai
    }

    const ipd = await prisma.iPD.findUnique({
        where: { id },
        select: { id: true, userId: true },
    });
    if (!ipd) return NextResponse.json({ error: 'IPD not found' }, { status: 404 });

    // A check-in the person has submitted but that has no plan yet is what needs building: regenerating
    // their previous plan would only make another version of last month's.
    const waitingCheckIn = await prisma.recalibration.findFirst({
        where: { userId: ipd.userId, status: 'submitted', ipdId: null },
        select: { cycleNumber: true },
    });
    if (waitingCheckIn) {
        const job = await enqueueAndDispatch({ userId: ipd.userId, triggeredBy: 'auto', skipReadiness: true });
        if (job.alreadyRunning) return NextResponse.json({ alreadyRunning: true, jobId: job.jobId }, { status: 409 });
        return NextResponse.json({
            jobId: job.jobId,
            status: 'PROCESSING',
            provider: 'openai',
            building: `Month ${waitingCheckIn.cycleNumber} plan from the customer's check-in`,
        });
    }

    const { jobId, alreadyRunning } = await enqueueIPDJob({
        userId: ipd.userId,
        ipdId: id,
        triggeredBy: 'admin',
    });

    if (alreadyRunning) {
        return NextResponse.json({ alreadyRunning: true, jobId }, { status: 409 });
    }

    dispatchIPDJob(jobId, ipd.userId, id, 'admin', provider);

    return NextResponse.json({ jobId, status: 'PROCESSING', provider });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const ipd = await prisma.iPD.findUnique({
        where: { id },
        select: { userId: true },
    });
    if (!ipd) return NextResponse.json({ error: 'IPD not found' }, { status: 404 });

    const job = await prisma.iPDGenerationJob.findFirst({
        where: {
            userId: ipd.userId,
            status: { in: ['PENDING', 'PROCESSING'] },
        },
        orderBy: { startedAt: 'desc' },
        select: { id: true },
    });
    if (!job) return NextResponse.json({ error: 'No active generation job' }, { status: 404 });

    await prisma.iPDGenerationJob.updateMany({
        where: { id: job.id, status: { in: ['PENDING', 'PROCESSING'] } },
        data: {
            status: 'FAILED',
            completedAt: new Date(),
            error: 'Generation stopped by admin',
        },
    });
    const abortedInProcess = abortIPDJob(job.id);

    return NextResponse.json({ stopped: true, jobId: job.id, abortedInProcess });
}

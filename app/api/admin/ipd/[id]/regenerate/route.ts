import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { enqueueIPDJob, dispatchIPDJob, cancelActiveJobForIPD } from '@/lib/ipd/worker';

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

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const cancelled = await cancelActiveJobForIPD(id);
    return NextResponse.json({ ok: true, cancelled });
}

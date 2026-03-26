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

// POST /api/doctor/cases/[id]/review
// body: { action: 'approve' | 'note', note?: string }
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isDoctorAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json();
    const { action, note } = body as { action: 'approve' | 'note'; note?: string };

    if (!action || !['approve', 'note'].includes(action)) {
        return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }

    const ipd = await prisma.iPD.findUnique({ where: { id } });
    if (!ipd) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    if (action === 'approve') {
        await prisma.iPD.update({
            where: { id },
            data: {
                state: 'DOCTOR_APPROVED',
                clinicalEvaluation: {
                    ...(typeof ipd.clinicalEvaluation === 'object' && ipd.clinicalEvaluation !== null
                        ? (ipd.clinicalEvaluation as Record<string, unknown>)
                        : {}),
                    doctorApproved: true,
                    doctorApprovedAt: new Date().toISOString(),
                    doctorNote: note || null,
                },
            },
        });

        await prisma.iPDChangeLog.create({
            data: {
                ipdId: id,
                actor: 'doctor',
                action: 'approve',
                summary: `Case approved${note ? ' with note' : ''}`,
                diff: note ? { note } : undefined,
            },
        });

        return NextResponse.json({ success: true, newState: 'DOCTOR_APPROVED' });
    }

    // action === 'note' — save note without changing state
    if (!note || note.trim().length < 10) {
        return NextResponse.json({ error: 'Note must be at least 10 characters' }, { status: 400 });
    }

    await prisma.iPD.update({
        where: { id },
        data: {
            clinicalEvaluation: {
                ...(typeof ipd.clinicalEvaluation === 'object' && ipd.clinicalEvaluation !== null
                    ? (ipd.clinicalEvaluation as Record<string, unknown>)
                    : {}),
                doctorNote: note.trim(),
                doctorNoteAt: new Date().toISOString(),
            },
        },
    });

    await prisma.iPDChangeLog.create({
        data: {
            ipdId: id,
            actor: 'doctor',
            action: 'note',
            summary: `Clinical note added (${note.trim().length} chars)`,
            diff: { note: note.trim() },
        },
    });

    return NextResponse.json({ success: true, newState: ipd.state });
}

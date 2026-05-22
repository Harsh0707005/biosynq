import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getAuthenticatedDoctor } from '@/lib/auth/doctorSession';
import { assertDoctorCanAccessIpd } from '@/lib/ipd/adminApproval';

/** Clone JSON for Prisma Json fields — avoids non-plain values / arrays breaking updates */
function cloneClinicalEvalJson(raw: unknown): Record<string, unknown> {
    if (raw == null) return {};
    if (typeof raw !== 'object' || Array.isArray(raw)) return {};
    try {
        return JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
    } catch {
        return {};
    }
}

// POST /api/doctor/cases/[id]/review
// body: { action: 'approve' | 'note' | 'hold', note?: string }
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    try {
        const doctor = await getAuthenticatedDoctor();
        if (!doctor) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { id } = await params;
        const body = await req.json();
        const { action, note } = body as { action: 'approve' | 'note' | 'hold'; note?: string };

        if (!action || !['approve', 'note', 'hold'].includes(action)) {
            return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
        }

        const ipd = await prisma.iPD.findUnique({ where: { id } });
        if (!ipd) return NextResponse.json({ error: 'Not found' }, { status: 404 });

        const access = assertDoctorCanAccessIpd(ipd);
        if (!access.ok) {
            return NextResponse.json({ error: access.error }, { status: access.status });
        }

        const base = cloneClinicalEvalJson(ipd.clinicalEvaluation);

        if (ipd.state === 'ESCALATION_PENDING' && (action === 'approve' || action === 'hold')) {
            return NextResponse.json(
                { error: 'Escalation is pending admin action. Regenerate IPD before doctor decision.' },
                { status: 409 },
            );
        }

        if (action === 'approve') {
            const trimmed = typeof note === 'string' ? note.trim() : '';
            const doctorNote =
                trimmed.length > 0
                    ? trimmed
                    : typeof base.doctorNote === 'string'
                      ? base.doctorNote
                      : base.doctorNote != null
                        ? String(base.doctorNote)
                        : null;

            const clinicalEvaluation: Prisma.InputJsonValue = {
                ...base,
                doctorApproved: true,
                doctorApprovedAt: new Date().toISOString(),
                doctorNote,
                escalationPending: false,
                escalationRequestedAt: null,
                escalationRequestedBy: null,
                escalationReason: null,
            };

            await prisma.iPD.update({
                where: { id },
                data: {
                    state: 'DOCTOR_APPROVED',
                    clinicalEvaluation,
                },
            });

            await prisma.iPDChangeLog.create({
                data: {
                    ipdId: id,
                    actor: 'doctor',
                    action: 'approve',
                    summary: `Case approved${trimmed ? ' with note' : ''}`,
                    diff: trimmed ? { note: trimmed } : undefined,
                },
            });

            return NextResponse.json({ success: true, newState: 'DOCTOR_APPROVED' });
        }

        if (action === 'hold') {
            const trimmed = typeof note === 'string' ? note.trim() : '';
            const clinicalEvaluation: Prisma.InputJsonValue = {
                ...base,
                doctorApproved: false,
                doctorApprovedAt: null,
                doctorNote: trimmed.length > 0 ? trimmed : (base.doctorNote ?? null),
                escalationPending: true,
                escalationRequestedAt: new Date().toISOString(),
                escalationRequestedBy: 'doctor',
                escalationReason: trimmed.length > 0 ? trimmed : 'Doctor requested hold/escalation',
            };

            await prisma.iPD.update({
                where: { id },
                data: {
                    state: 'ESCALATION_PENDING',
                    clinicalEvaluation,
                },
            });

            await prisma.iPDChangeLog.create({
                data: {
                    ipdId: id,
                    actor: 'doctor',
                    action: 'hold',
                    summary: 'Case put on hold and escalated to admin',
                    diff: trimmed ? { note: trimmed } : { escalation: true },
                },
            });

            return NextResponse.json({ success: true, newState: 'ESCALATION_PENDING' });
        }

        // action === 'note' — save note without changing state
        if (!note || note.trim().length < 10) {
            return NextResponse.json({ error: 'Note must be at least 10 characters' }, { status: 400 });
        }

        const trimmedNote = note.trim();
        const clinicalEvaluation: Prisma.InputJsonValue = {
            ...base,
            doctorNote: trimmedNote,
            doctorNoteAt: new Date().toISOString(),
        };

        await prisma.iPD.update({
            where: { id },
            data: { clinicalEvaluation },
        });

        await prisma.iPDChangeLog.create({
            data: {
                ipdId: id,
                actor: 'doctor',
                action: 'note',
                summary: `Clinical note added (${trimmedNote.length} chars)`,
                diff: { note: trimmedNote },
            },
        });

        return NextResponse.json({ success: true, newState: ipd.state });
    } catch (e) {
        console.error('POST /api/doctor/cases/[id]/review:', e);
        return NextResponse.json(
            { success: false, error: 'Could not save. Please try again.' },
            { status: 500 },
        );
    }
}

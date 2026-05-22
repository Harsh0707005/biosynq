import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAuthenticatedDoctor } from '@/lib/auth/doctorSession';
import { assertDoctorCanAccessIpd } from '@/lib/ipd/adminApproval';

/** POST — persist doctor-editable report draft under clinicalEvaluation.doctorReportOverrides */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const doctor = await getAuthenticatedDoctor();
    if (!doctor) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    let body: { overrides?: unknown };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    if (body.overrides == null || typeof body.overrides !== 'object') {
        return NextResponse.json({ error: 'Missing overrides' }, { status: 400 });
    }

    const ipd = await prisma.iPD.findUnique({ where: { id } });
    if (!ipd) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const access = assertDoctorCanAccessIpd(ipd);
    if (!access.ok) {
        return NextResponse.json({ error: access.error }, { status: access.status });
    }

    const ce = (ipd.clinicalEvaluation as Record<string, unknown> | null) ?? {};

    await prisma.iPD.update({
        where: { id },
        data: {
            clinicalEvaluation: {
                ...ce,
                doctorReportOverrides: body.overrides,
            } as object,
        },
    });

    await prisma.iPDChangeLog.create({
        data: {
            ipdId: id,
            actor: 'doctor',
            action: 'note',
            summary: 'Saved doctor report draft (field edits)',
            diff: { doctorReportOverrides: true },
        },
    });

    return NextResponse.json({ success: true });
}

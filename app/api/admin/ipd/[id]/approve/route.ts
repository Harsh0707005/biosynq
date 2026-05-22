import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma/db';
import { applyAdminApproval, resetAdminApprovalFields } from '@/lib/ipd/adminApproval';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

function asObj(v: unknown): Record<string, unknown> | null {
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    return null;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    let body: { action?: string } = {};
    try {
        body = await req.json();
    } catch {
        body = {};
    }
    const action = body.action === 'revoke' ? 'revoke' : 'approve';

    const ipd = await prisma.iPD.findUnique({ where: { id } });
    if (!ipd) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const ce = asObj(ipd.clinicalEvaluation) ?? {};
    const sectionCount = Array.isArray(ce.ipdSections) ? ce.ipdSections.length : 0;

    if (action === 'approve') {
        if (!sectionCount) {
            return NextResponse.json(
                { error: 'Generate IPD sections before releasing to the doctor panel.' },
                { status: 400 },
            );
        }
        if (!['STACK_GENERATED', 'ESCALATION_PENDING'].includes(ipd.state)) {
            return NextResponse.json(
                { error: `Cannot release IPD in state ${ipd.state} to doctors.` },
                { status: 400 },
            );
        }

        const clinicalEvaluation = applyAdminApproval(ce) as Prisma.InputJsonValue;
        await prisma.iPD.update({
            where: { id },
            data: { clinicalEvaluation },
        });

        await prisma.iPDChangeLog.create({
            data: {
                ipdId: id,
                actor: 'admin',
                action: 'admin_approve',
                summary: 'IPD released to doctor panel for review',
            },
        });

        return NextResponse.json({
            success: true,
            adminApproved: true,
            adminApprovedAt: (clinicalEvaluation as Record<string, unknown>).adminApprovedAt,
        });
    }

    const clinicalEvaluation = resetAdminApprovalFields(ce) as Prisma.InputJsonValue;
    await prisma.iPD.update({
        where: { id },
        data: { clinicalEvaluation },
    });

    await prisma.iPDChangeLog.create({
        data: {
            ipdId: id,
            actor: 'admin',
            action: 'admin_revoke',
            summary: 'Doctor panel access revoked — awaiting admin re-approval',
        },
    });

    return NextResponse.json({ success: true, adminApproved: false });
}

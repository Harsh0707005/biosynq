import { NextRequest, NextResponse, after } from 'next/server';
import { notifyAllDoctorsNewCase } from '@/lib/whatsapp/journey/doctorMessages';
import { sendKitConfirmationRequest } from '@/lib/whatsapp/journey/kitConfirmationMessages';
import { Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma/db';
import { applyAdminApproval, applyResubmitToDoctor, resetAdminApprovalFields } from '@/lib/ipd/adminApproval';
import { generateAndStoreUserReport } from '@/lib/ipd/generateAndStoreUserReport';
import { sendPlanReadyEmail } from '@/lib/email/planReadyEmail';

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
    let body: { action?: string; foundersDiscount?: boolean; doctorName?: string; confirmation?: string } = {};
    try {
        body = await req.json();
    } catch {
        body = {};
    }
    const action = body.action === 'record_doctor_approval' ? 'record_doctor_approval'
        : body.action === 'revoke' ? 'revoke'
        : body.action === 'release_to_user' ? 'release_to_user'
        : body.action === 'resubmit_to_doctor' ? 'resubmit_to_doctor'
        : 'approve';

    const ipd = await prisma.iPD.findUnique({ where: { id } });
    if (!ipd) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const ce = asObj(ipd.clinicalEvaluation) ?? {};

    // ── Doctor's sign-off received outside the doctor panel ───────────────────
    // For when the doctor has reviewed the case (from the PDF, say) but cannot log in. The doctor
    // panel's own approval stays the normal route; this records that an admin entered the approval on
    // the doctor's written confirmation, and says so in the record rather than posing as the doctor.
    if (action === 'record_doctor_approval') {
        const doctorName = typeof body.doctorName === 'string' ? body.doctorName.trim() : '';
        const confirmation = typeof body.confirmation === 'string' ? body.confirmation.trim() : '';
        if (!doctorName) return NextResponse.json({ error: "Enter the doctor's name." }, { status: 400 });
        if (confirmation.length < 10) {
            return NextResponse.json(
                { error: "Describe the doctor's confirmation (for example: approved on WhatsApp on 14 Oct, incl. the allergy flag)." },
                { status: 400 },
            );
        }
        if (ipd.state !== 'STACK_GENERATED' || ce.adminApproved !== true) {
            return NextResponse.json(
                { error: `Only a case released to the doctor panel (Stack Generated) can be approved this way. Current: ${ipd.state}.` },
                { status: 400 },
            );
        }
        const now = new Date().toISOString();
        await prisma.iPD.update({
            where: { id },
            data: {
                state: 'DOCTOR_APPROVED',
                clinicalEvaluation: {
                    ...ce,
                    doctorApproved: true,
                    doctorApprovedAt: now,
                    doctorApprovedById: null,
                    doctorApprovedByName: doctorName,
                    doctorNote: confirmation,
                    doctorApprovalRecordedByAdmin: true,
                    escalationPending: false,
                } as Prisma.InputJsonValue,
            },
        });
        await prisma.iPDChangeLog.create({
            data: {
                ipdId: id,
                actor: 'admin',
                action: 'doctor_approval_recorded',
                summary: `Doctor approval recorded by admin on ${doctorName}'s written confirmation (offline)`,
                diff: { doctorName, confirmation, recordedAt: now, stackChanged: false } as Prisma.InputJsonValue,
            },
        });
        return NextResponse.json({ success: true, newState: 'DOCTOR_APPROVED' });
    }

    // ── Release to doctors (Step 1) ───────────────────────────────────────────
    if (action === 'approve') {
        if (!['STACK_GENERATED', 'ESCALATION_PENDING'].includes(ipd.state)) {
            return NextResponse.json(
                { error: `Cannot release IPD in state ${ipd.state} to doctors.` },
                { status: 400 },
            );
        }

        const clinicalEvaluation = applyAdminApproval(ce) as Prisma.InputJsonValue;
        // After hold/escalation, releasing to doctors again must unlock editability —
        // clear escalation flags (via applyAdminApproval) and restore STACK_GENERATED.
        await prisma.iPD.update({
            where: { id },
            data: {
                clinicalEvaluation,
                ...(ipd.state === 'ESCALATION_PENDING' ? { state: 'STACK_GENERATED' } : {}),
            },
        });

        // Tell every active doctor: runs after the response is sent, and Next keeps the function alive
        // until it resolves.
        after(() =>
            notifyAllDoctorsNewCase(id).catch((err) =>
                console.error('[approve] doctor WA notification failed:', err),
            ),
        );

        await prisma.iPDChangeLog.create({
            data: {
                ipdId: id,
                actor: 'admin',
                action: 'admin_approve',
                summary:
                    ipd.state === 'ESCALATION_PENDING'
                        ? 'Escalation cleared — IPD re-released to doctor panel for review'
                        : 'IPD released to doctor panel for review',
            },
        });

        return NextResponse.json({
            success: true,
            adminApproved: true,
            adminApprovedAt: (clinicalEvaluation as Record<string, unknown>).adminApprovedAt,
        });
    }

    // ── Send back to doctor review without regenerating ───────────────────────
    if (action === 'resubmit_to_doctor') {
        if (!['DOCTOR_APPROVED', 'ADMIN_APPROVED'].includes(ipd.state)) {
            return NextResponse.json(
                { error: `Cannot send IPD in state ${ipd.state} back to doctor review.` },
                { status: 400 },
            );
        }

        const clinicalEvaluation = applyResubmitToDoctor(ce) as Prisma.InputJsonValue;
        await prisma.iPD.update({
            where: { id },
            data: {
                clinicalEvaluation,
                state: 'STACK_GENERATED',
            },
        });

        after(() =>
            notifyAllDoctorsNewCase(id).catch((err) =>
                console.error('[resubmit_to_doctor] doctor WA notification failed:', err),
            ),
        );

        await prisma.iPDChangeLog.create({
            data: {
                ipdId: id,
                actor: 'admin',
                action: 'admin_resubmit_to_doctor',
                summary: `IPD sent back to doctor review without regenerating (was ${ipd.state})`,
            },
        });

        return NextResponse.json({
            success: true,
            adminApproved: true,
            state: 'STACK_GENERATED',
            adminApprovedAt: (clinicalEvaluation as Record<string, unknown>).adminApprovedAt,
        });
    }

    // ── Release to user (Step 2 — after doctor approval) ─────────────────────
    if (action === 'release_to_user') {
        if (ipd.state !== 'DOCTOR_APPROVED') {
            return NextResponse.json(
                { error: `Cannot release IPD to user — current state is ${ipd.state}. Requires DOCTOR_APPROVED.` },
                { status: 400 },
            );
        }

        const foundersDiscount = body.foundersDiscount === true;
        await prisma.iPD.update({
            where: { id },
            data: { state: 'ADMIN_APPROVED', foundersDiscount },
        });

        await prisma.iPDChangeLog.create({
            data: {
                ipdId: id,
                actor: 'admin',
                action: 'admin_release_to_user',
                summary: foundersDiscount
                    ? 'IPD released to user with Founders Benefit discount (₹1,000 off)'
                    : 'IPD released to user — supplement purchase now available',
            },
        });

        // Auto-generate user report + email the user — runs after the response is sent (see note above).
        after(() => {
            generateAndStoreUserReport(ipd.userId).catch((err) =>
                console.error('[release_to_user] user report generation failed:', err),
            );
            sendKitConfirmationRequest(ipd.userId);
            sendPlanReadyEmail(ipd.userId).catch((err) =>
                console.error('[release_to_user] plan-ready email failed:', err),
            );
        });

        return NextResponse.json({ success: true, state: 'ADMIN_APPROVED', foundersDiscount });
    }

    // ── Revoke doctor access (Step 1 revoke) ─────────────────────────────────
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

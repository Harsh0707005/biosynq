import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma/db';
import { ADMIN_SESSION_COOKIE, isAdminAuthed } from '@/lib/admin/isAdminAuthed';
import { getAdminApproval, isIpdVisibleToDoctor } from '@/lib/ipd/adminApproval';

/** Same SLA window the doctor panel shows on its queue (5 hours). */
const SLA_MINS = 5 * 60;

function minutesSince(date: Date | string): number {
    return Math.floor((Date.now() - new Date(date).getTime()) / 60000);
}

function asRecord(val: unknown): Record<string, unknown> {
    if (!val || typeof val !== 'object' || Array.isArray(val)) return {};
    return val as Record<string, unknown>;
}

function str(val: unknown): string | null {
    return typeof val === 'string' && val.length > 0 ? val : null;
}

/**
 * GET /api/admin/doctors/[id]/stats
 *
 * Gives admin the same picture a doctor gets on their own dashboard — the shared
 * case queue (the doctor panel is not per-doctor assigned, every doctor sees the
 * same queue) — plus the work attributed to this specific doctor.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    if (!isAdminAuthed(cookieStore.get(ADMIN_SESSION_COOKIE)?.value)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const doctor = await prisma.doctor.findUnique({
        where: { id },
        select: { id: true, name: true, email: true, phone: true, registrationNumber: true, isActive: true, createdAt: true },
    });
    if (!doctor) {
        return NextResponse.json({ error: 'Doctor not found' }, { status: 404 });
    }

    // Mirror /api/doctor/cases: one case per user, always the latest IPD version.
    const latestPerUser = await prisma.iPD.groupBy({
        by: ['userId'],
        _max: { version: true },
    });

    const latestRows = latestPerUser.filter((row) => row._max.version != null);

    const ipds = latestRows.length === 0
        ? []
        : await prisma.iPD.findMany({
            where: {
                OR: latestRows.map((row) => ({ userId: row.userId, version: row._max.version! })),
                state: {
                    in: [
                        'STACK_GENERATED',
                        'DOCTOR_APPROVED',
                        'ESCALATION_PENDING',
                        'ADMIN_APPROVED',
                        'ACTIVE_CYCLE',
                        'REVIEW_WINDOW',
                        'PAUSED',
                        'TERMINATED',
                    ],
                },
            },
            orderBy: { createdAt: 'asc' },
            include: { user: { select: { id: true, name: true, age: true, gender: true } } },
        });

    const visible = ipds.filter((ipd) =>
        isIpdVisibleToDoctor({ state: ipd.state, clinicalEvaluation: ipd.clinicalEvaluation }),
    );

    const cases = visible.map((ipd) => {
        const ce = asRecord(ipd.clinicalEvaluation);
        const slaSince = getAdminApproval(ipd.clinicalEvaluation).adminApprovedAt ?? ipd.createdAt;
        return {
            id: ipd.id,
            userId: ipd.userId,
            userName: ipd.user.name,
            userAge: ipd.user.age,
            userGender: ipd.user.gender,
            version: ipd.version,
            state: ipd.state,
            reportType: ipd.reportType,
            createdAt: ipd.createdAt,
            updatedAt: ipd.updatedAt,
            slaSince,
            slaBreached: ipd.state === 'STACK_GENERATED' && minutesSince(slaSince) >= SLA_MINS,
            doctorApprovedAt: str(ce.doctorApprovedAt),
            doctorApprovedById: str(ce.doctorApprovedById),
            doctorApprovedByName: str(ce.doctorApprovedByName),
            escalationRequestedById: str(ce.escalationRequestedById),
            doctorNote: str(ce.doctorNote),
        };
    });

    const pending = cases.filter((c) => c.state === 'STACK_GENERATED');
    const escalated = cases.filter((c) => c.state === 'ESCALATION_PENDING');
    // The doctor panel's "Completed" tab is everything in the queue that has left review.
    const completed = cases.filter(
        (c) => c.state !== 'STACK_GENERATED' && c.state !== 'ESCALATION_PENDING',
    );

    // Cases whose current version carries this doctor's approval stamp.
    const approvedByThisDoctor = cases.filter((c) => c.doctorApprovedById === doctor.id);
    const escalatedByThisDoctor = escalated.filter((c) => c.escalationRequestedById === doctor.id);

    // Attributed activity, including approvals on versions that have since been superseded.
    const logs = await prisma.iPDChangeLog.findMany({
        where: {
            actor: 'doctor',
            diff: { path: ['doctorId'], equals: doctor.id },
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
        include: {
            ipd: {
                select: {
                    id: true,
                    version: true,
                    state: true,
                    userId: true,
                    user: { select: { name: true } },
                },
            },
        },
    });

    const now = Date.now();
    const DAY = 24 * 60 * 60 * 1000;
    const approvalLogs = logs.filter((l) => l.action === 'approve');
    const holdLogs = logs.filter((l) => l.action === 'hold');
    const noteLogs = logs.filter((l) => l.action === 'note');

    const within = (days: number) =>
        approvalLogs.filter((l) => now - new Date(l.createdAt).getTime() <= days * DAY).length;

    // Turnaround: admin release → doctor approval, over cases still stamped by this doctor.
    const turnarounds = approvedByThisDoctor
        .map((c) => {
            if (!c.doctorApprovedAt) return null;
            const start = new Date(c.slaSince).getTime();
            const end = new Date(c.doctorApprovedAt).getTime();
            const mins = Math.round((end - start) / 60000);
            return Number.isFinite(mins) && mins >= 0 ? mins : null;
        })
        .filter((v): v is number => v != null);

    const avgTurnaroundMins = turnarounds.length
        ? Math.round(turnarounds.reduce((a, b) => a + b, 0) / turnarounds.length)
        : null;

    const withinSla = turnarounds.filter((m) => m < SLA_MINS).length;

    return NextResponse.json({
        doctor,
        slaMins: SLA_MINS,
        // What this doctor sees on their own dashboard — the queue is shared by all doctors.
        queue: {
            total: cases.length,
            pending: pending.length,
            escalated: escalated.length,
            completed: completed.length,
            slaBreached: pending.filter((c) => c.slaBreached).length,
            oldestPendingSince: pending.length > 0 ? pending[0].slaSince : null,
        },
        // Work attributed to this doctor specifically.
        activity: {
            approvals: approvalLogs.length,
            holds: holdLogs.length,
            notes: noteLogs.length,
            approvalsLast7Days: within(7),
            approvalsLast30Days: within(30),
            currentCasesApproved: approvedByThisDoctor.length,
            currentCasesEscalated: escalatedByThisDoctor.length,
            avgTurnaroundMins,
            withinSla,
            turnaroundSample: turnarounds.length,
        },
        pendingCases: pending,
        escalatedCases: escalated,
        completedCases: completed.slice(0, 50),
        recentActivity: logs.slice(0, 25).map((l) => ({
            id: l.id,
            ipdId: l.ipdId,
            action: l.action,
            summary: l.summary,
            createdAt: l.createdAt,
            userName: l.ipd?.user?.name ?? null,
            version: l.ipd?.version ?? null,
        })),
    });
}

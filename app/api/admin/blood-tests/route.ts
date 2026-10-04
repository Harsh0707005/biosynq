import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { checkReadiness, runAutoGeneratePipeline } from '@/lib/ipd/autoGeneratePipeline';
import { finalizeQuestionnaireForUser } from '@/lib/quiz/finalizeQuestionnaire';
import { parseBookingNotes } from '@/lib/blood-report/parseBookingNotes';
import { resolveStoredFileUrl } from '@/lib/storage/resolveFileUrl';
import {
    sendPhase2BookingConfirmation,
    sendPhase2SampleCollected,
    sendPhase2ResultsReceived,
} from '@/lib/whatsapp/journey/phase2Messages';
import { notifyAdminsBloodTestCancelled } from '@/lib/whatsapp/journey/adminMessages';

/** Statuses that are no longer an active/schedulable booking. */
const TERMINAL_BLOOD_STATUSES = new Set(['cancelled', 'completed', 'analyzed']);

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
    const statusFilter = searchParams.get('status') || '';
    const search = searchParams.get('search') || '';

    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {};
    if (statusFilter) where.status = statusFilter;
    if (search) {
        where.user = {
            OR: [
                { name: { contains: search, mode: 'insensitive' as const } },
                { phoneNumber: { contains: search } },
            ],
        };
    }

    const [reports, total] = await Promise.all([
        prisma.bloodReport.findMany({
            where,
            skip,
            take: limit,
            orderBy: { createdAt: 'desc' },
            include: {
                user: {
                    select: { id: true, name: true, phoneNumber: true, age: true, gender: true },
                },
            },
        }),
        prisma.bloodReport.count({ where }),
    ]);

    // Latest IPD per user, so a row can link straight to that user's IPD page.
    // Ordered by version desc, so the first row seen for a user is their newest.
    const userIds = [...new Set(reports.map((r) => r.userId))];
    const userIpds = userIds.length
        ? await prisma.iPD.findMany({
              where: { userId: { in: userIds } },
              orderBy: { version: 'desc' },
              select: { id: true, userId: true },
          })
        : [];
    const latestIpdByUser = new Map<string, string>();
    for (const ipd of userIpds) {
        if (!latestIpdByUser.has(ipd.userId)) latestIpdByUser.set(ipd.userId, ipd.id);
    }

    const reportsWithUrls = await Promise.all(
        reports.map(async (r) => {
            // Use structured columns when available; fall back to parsing legacy notes for older records.
            const parsedNotes = parseBookingNotes(r.notes);
            const collectionAddress = r.collectionAddress ?? parsedNotes.address;
            const requestedDate = r.requestedDate ?? parsedNotes.requestedDate;
            const requestedTime = r.requestedTime ?? parsedNotes.requestedTime;
            return {
                id: r.id,
                userId: r.userId,
                ipdId: latestIpdByUser.get(r.userId) ?? null,
                userName: r.user.name,
                userPhone: r.user.phoneNumber,
                userAge: r.user.age,
                userGender: r.user.gender,
                reportType: r.reportType,
                status: r.status,
                notes: r.notes ?? null,
                bookingSource: parsedNotes.source,
                collectionAddress,
                requestedDate,
                requestedTime,
                appointmentId: r.appointmentId,
                appointmentDate: r.appointmentDate,
                sampleCollectedAt: r.sampleCollectedAt,
                completedAt: r.completedAt,
                fileUrl: await resolveStoredFileUrl(r.fileUrl),
                paymentType: r.paymentType ?? null,
                isOpened: r.isOpened,
                createdAt: r.createdAt,
            };
        }),
    );

    return NextResponse.json({
        reports: reportsWithUrls,
        pagination: {
            total,
            page,
            limit,
            pages: Math.ceil(total / limit),
        },
    });
}

export async function PATCH(req: NextRequest) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;

    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { reportId, status, appointmentDate } = await req.json();

    if (!reportId) {
        return NextResponse.json({ error: 'reportId is required' }, { status: 400 });
    }

    // Soft-cancel a Thyrocare booking (same semantics as /api/booking/cancel) and
    // notify admins via admin_bw_cancelled_notification.
    if (status === 'cancelled') {
        const existing = await prisma.bloodReport.findUnique({
            where: { id: reportId },
            include: {
                user: {
                    select: { id: true, name: true, phoneNumber: true, whatsappNumber: true },
                },
            },
        });

        if (!existing) {
            return NextResponse.json({ error: 'Report not found' }, { status: 404 });
        }
        if (existing.reportType !== 'thyrocare') {
            return NextResponse.json(
                { error: 'Only Thyrocare bookings can be cancelled.' },
                { status: 400 },
            );
        }
        if (TERMINAL_BLOOD_STATUSES.has(existing.status)) {
            return NextResponse.json(
                { error: `Cannot cancel a booking in status '${existing.status}'.` },
                { status: 400 },
            );
        }

        const cancelledDate = existing.requestedDate ?? '';
        const cancelledTime = existing.requestedTime ?? '';
        const parsedNotes = parseBookingNotes(existing.notes);
        const addressParts = [
            existing.collectionAddress ?? parsedNotes.address,
            existing.collectionMainAddress,
            existing.collectionCity,
            existing.collectionState,
            existing.collectionPincode,
        ].filter((part): part is string => typeof part === 'string' && part.trim().length > 0);

        const report = await prisma.bloodReport.update({
            where: { id: reportId },
            data: { status: 'cancelled', isOpened: true },
            select: { id: true, status: true, userId: true },
        });

        void notifyAdminsBloodTestCancelled({
            userId: existing.userId,
            patientName: existing.user.name || 'Unknown patient',
            patientPhone: existing.user.phoneNumber || existing.user.whatsappNumber || null,
            date: cancelledDate || '—',
            time: cancelledTime || '—',
            address: addressParts.join(', ') || '—',
        });

        return NextResponse.json({ success: true, status: report.status });
    }

    const updateData: Record<string, unknown> = { isOpened: true };

    if (status) {
        updateData.status = status;
        if (status === 'sample_collected') updateData.sampleCollectedAt = new Date();
        if (status === 'processing') updateData.processingStartedAt = new Date();
        if (status === 'completed' || status === 'analyzed') updateData.completedAt = new Date();
    }

    if (appointmentDate !== undefined) {
        updateData.appointmentDate = appointmentDate ? new Date(appointmentDate) : null;
        // Auto-advance to scheduled when appointment date is set on a pending report
        if (appointmentDate && !status) updateData.status = 'scheduled';
    }

    // Only isOpened would mean nothing meaningful was requested
    if (!status && appointmentDate === undefined) {
        return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
    }

    const report = await prisma.bloodReport.update({
        where: { id: reportId },
        data: updateData,
        select: { id: true, status: true, userId: true, appointmentDate: true },
    });

    // WhatsApp Phase 2 hooks — fire-and-forget, never block the admin response.
    const finalStatus = report.status;
    setImmediate(async () => {
        try {
            // Booking confirmed (appointmentDate was set in this request).
            if (appointmentDate && report.appointmentDate) {
                await sendPhase2BookingConfirmation(report.userId, report.appointmentDate);
            }
            if (finalStatus === 'sample_collected') {
                await sendPhase2SampleCollected(report.userId);
            }
            if (finalStatus === 'completed' || finalStatus === 'analyzed') {
                await sendPhase2ResultsReceived(report.userId);
            }
        } catch (err) {
            console.error('[BloodTests PATCH] WhatsApp phase2 hook error:', err);
        }
    });

    // Auto-trigger IPD pipeline when blood report is completed/analyzed
    if (status === 'completed' || status === 'analyzed') {
        // Readiness needs an assessment, which the Part 2 submit normally creates. If that never
        // landed, results arriving are the second chance to score the questionnaire; the call is
        // a no-op for anyone who already has a plan or has not finished answering.
        (async () => {
            // Finalizing queues the plan itself, so it is one or the other, never both.
            const rescued = await finalizeQuestionnaireForUser(report.userId).catch(err => {
                console.error('[BloodTests PATCH] Finalize error:', err);
                return null;
            });
            if (rescued?.finalized) {
                console.log(`[BloodTests PATCH] Scored a questionnaire that was never finalized for user ${report.userId.slice(-8)}`);
                return;
            }

            const { ready } = await checkReadiness(report.userId);
            if (!ready) return;
            console.log(`[BloodTests PATCH] Triggering auto-pipeline for user ${report.userId.slice(-8)}`);
            const result = await runAutoGeneratePipeline(report.userId);
            console.log(`[BloodTests PATCH] Pipeline result:`, result);
        })().catch(err => console.error('[BloodTests PATCH] Pipeline error:', err));
    }

    return NextResponse.json({ success: true, status: report.status });
}

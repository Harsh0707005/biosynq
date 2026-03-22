import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'biosynq-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'biosynq-secret'))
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

    const skip = (page - 1) * limit;

    const where = statusFilter ? { status: statusFilter } : {};

    const [reports, total] = await Promise.all([
        prisma.bloodReport.findMany({
            where,
            skip,
            take: limit,
            orderBy: { createdAt: 'desc' },
            include: {
                user: {
                    select: { id: true, name: true, phoneNumber: true },
                },
            },
        }),
        prisma.bloodReport.count({ where }),
    ]);

    return NextResponse.json({
        reports: reports.map((r) => ({
            id: r.id,
            userId: r.userId,
            userName: r.user.name,
            userPhone: r.user.phoneNumber,
            reportType: r.reportType,
            status: r.status,
            appointmentId: r.appointmentId,
            appointmentDate: r.appointmentDate,
            sampleCollectedAt: r.sampleCollectedAt,
            completedAt: r.completedAt,
            fileUrl: r.fileUrl,
            createdAt: r.createdAt,
        })),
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

    const updateData: Record<string, unknown> = {};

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

    if (Object.keys(updateData).length === 0) {
        return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
    }

    const report = await prisma.bloodReport.update({
        where: { id: reportId },
        data: updateData,
    });

    return NextResponse.json({ success: true, status: report.status });
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { deleteWaitlistPhoneSideEffectsTx } from '@/lib/waitlist/deleteWaitlistPhoneSideEffects';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';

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
    const search = searchParams.get('search') || '';
    const ipdState = searchParams.get('ipdState') || '';
    const bloodStatus = searchParams.get('bloodStatus') || '';
    const orderStatus = searchParams.get('orderStatus') || '';

    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = search
        ? {
              OR: [
                  { name: { contains: search, mode: 'insensitive' as const } },
                  { phoneNumber: { contains: search } },
              ],
          }
        : {};
    if (ipdState) where.ipds = { some: { state: ipdState } };
    if (bloodStatus) where.bloodReports = { some: { status: bloodStatus } };
    if (orderStatus) where.orders = { some: { status: orderStatus } };

    const [users, total] = await Promise.all([
        prisma.user.findMany({
            where,
            skip,
            take: limit,
            orderBy: { createdAt: 'desc' },
            include: {
                orders: {
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                    select: { id: true, status: true, amount: true, createdAt: true },
                },
                bloodReports: {
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                    select: { id: true, status: true, reportType: true, createdAt: true },
                },
                ipds: {
                    orderBy: { version: 'desc' },
                    take: 1,
                    select: { id: true, state: true, version: true },
                },
            },
        }),
        prisma.user.count({ where }),
    ]);

    return NextResponse.json({
        users: users.map((u) => ({
            id: u.id,
            name: u.name,
            phoneNumber: u.phoneNumber,
            age: u.age,
            gender: u.gender,
            hasCompletedOnboarding: u.hasCompletedOnboarding,
            hasCompletedQuiz: u.hasCompletedQuiz,
            createdAt: u.createdAt,
            latestOrder: u.orders[0] || null,
            latestBloodReport: u.bloodReports[0] || null,
            latestIPD: u.ipds[0] || null,
        })),
        pagination: {
            total,
            page,
            limit,
            pages: Math.ceil(total / limit),
        },
    });
}

export async function DELETE(req: NextRequest) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;

    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = req.nextUrl.searchParams.get('id');
    if (!userId) {
        return NextResponse.json({ error: 'Missing user id' }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, phoneNumber: true },
    });

    if (!existing) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const deletedCounts = await prisma.$transaction(async (tx) => {
        const phoneCleanup = await deleteWaitlistPhoneSideEffectsTx(tx, existing.phoneNumber);

        const [deletedWaitlist, deletedAssessments, deletedConversations] = await Promise.all([
            tx.waitlistUser.deleteMany({
                where: { phoneNumber: existing.phoneNumber },
            }),
            tx.userAssessment.deleteMany({
                where: { userId: existing.id },
            }),
            tx.whatsAppConversation.deleteMany({
                where: { userId: existing.id },
            }),
        ]);

        // Delete the user last so FK cascades can remove tightly coupled rows.
        await tx.user.delete({
            where: { id: userId },
        });

        return {
            waitlist: deletedWaitlist.count,
            authOtps: phoneCleanup.authOtps,
            userAssessments: deletedAssessments.count,
            whatsAppConversations: phoneCleanup.whatsAppConversations + deletedConversations.count,
        };
    });

    return NextResponse.json({
        success: true,
        deletedUser: {
            id: existing.id,
            name: existing.name,
            phoneNumber: existing.phoneNumber,
        },
        deletedRecords: deletedCounts,
    });
}

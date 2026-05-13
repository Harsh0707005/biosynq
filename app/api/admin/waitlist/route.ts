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
    const limit = parseInt(searchParams.get('limit') || '50', 10);
    const search = searchParams.get('search') || '';

    const skip = (page - 1) * limit;

    const where = search
        ? {
              OR: [
                  { name: { contains: search, mode: 'insensitive' as const } },
                  { phoneNumber: { contains: search } },
                  { email: { contains: search, mode: 'insensitive' as const } },
              ],
          }
        : {};

    const [users, total] = await Promise.all([
        prisma.waitlistUser.findMany({
            where,
            skip,
            take: limit,
            orderBy: { createdAt: 'desc' },
        }),
        prisma.waitlistUser.count({ where }),
    ]);

    return NextResponse.json({
        users,
        pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    });
}

export async function DELETE(req: NextRequest) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const waitlistId = req.nextUrl.searchParams.get('id');
    if (!waitlistId) {
        return NextResponse.json({ error: 'Missing waitlist id' }, { status: 400 });
    }

    const existing = await prisma.waitlistUser.findUnique({
        where: { id: waitlistId },
        select: { id: true, name: true, phoneNumber: true },
    });

    if (!existing) {
        return NextResponse.json({ error: 'Waitlist user not found' }, { status: 404 });
    }

    const deletedRelated = await prisma.$transaction(async (tx) => {
        const related = await deleteWaitlistPhoneSideEffectsTx(tx, existing.phoneNumber);
        await tx.waitlistUser.delete({
            where: { id: waitlistId },
        });
        return related;
    });

    return NextResponse.json({
        success: true,
        deletedWaitlistUser: existing,
        deletedRelated,
    });
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';

/**
 * Customer lookup for the lab booking screen.
 *
 * Deliberately not the main Users route: that one loads every user into memory to derive
 * journey status, which is far too much work for a type-ahead.
 */
export async function GET(req: NextRequest) {
    if (!(await getAdminSession())) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const q = (req.nextUrl.searchParams.get('q') ?? '').trim();
    if (q.length < 2) return NextResponse.json({ users: [] });

    const users = await prisma.user.findMany({
        where: {
            OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { email: { contains: q, mode: 'insensitive' } },
                { phoneNumber: { contains: q } },
                { whatsappNumber: { contains: q } },
            ],
        },
        select: {
            id: true,
            name: true,
            email: true,
            phoneNumber: true,
            whatsappNumber: true,
            age: true,
            gender: true,
            addressLine: true,
            addressCity: true,
            addressState: true,
            addressPincode: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 12,
    });

    return NextResponse.json({ users });
}

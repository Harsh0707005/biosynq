import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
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

    try {
        const rows = await prisma.consultation.findMany({
            orderBy: { createdAt: 'desc' },
            take: 500,
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        phoneNumber: true,
                        whatsappNumber: true,
                    },
                },
            },
        });

        return NextResponse.json({
            consultations: rows.map((c) => ({
                id: c.id,
                status: c.status,
                preferredDate: c.preferredDate?.toISOString() ?? null,
                scheduledDate: c.scheduledDate?.toISOString() ?? null,
                notes: c.notes,
                isOpened: c.isOpened,
                createdAt: c.createdAt.toISOString(),
                updatedAt: c.updatedAt.toISOString(),
                user: c.user
                    ? {
                          id: c.user.id,
                          name: c.user.name,
                          phoneNumber: c.user.phoneNumber,
                          whatsappNumber: c.user.whatsappNumber,
                      }
                    : null,
            })),
        });
    } catch (e) {
        console.error('[admin/consultations]', e);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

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

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;

    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const status = body.status as string | undefined;

    if (status !== 'pending' && status !== 'done') {
        return NextResponse.json({ error: 'Invalid status. Use pending or done.' }, { status: 400 });
    }

    try {
        const existing = await prisma.consultation.findUnique({ where: { id } });
        if (!existing) {
            return NextResponse.json({ error: 'Not found' }, { status: 404 });
        }

        const updated = await prisma.consultation.update({
            where: { id },
            data: { status, isOpened: true },
        });

        return NextResponse.json({
            id: updated.id,
            status: updated.status,
            isOpened: updated.isOpened,
            updatedAt: updated.updatedAt.toISOString(),
        });
    } catch (e) {
        console.error('[admin/consultations/patch]', e);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

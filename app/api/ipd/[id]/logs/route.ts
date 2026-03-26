import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const DOCTOR_PASSWORD = process.env.DOCTOR_PASSWORD || 'uveraa-doctor-2024';

function isAuthed(token: string | undefined, password: string): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(password + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

// GET /api/ipd/[id]/logs — fetch change logs for an IPD
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const adminToken = cookieStore.get('admin_session')?.value;
    const doctorToken = cookieStore.get('doctor_session')?.value;

    if (!isAuthed(adminToken, ADMIN_PASSWORD) && !isAuthed(doctorToken, DOCTOR_PASSWORD)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const logs = await prisma.iPDChangeLog.findMany({
        where: { ipdId: id },
        orderBy: { createdAt: 'desc' },
        take: 100,
    });

    return NextResponse.json({ logs });
}

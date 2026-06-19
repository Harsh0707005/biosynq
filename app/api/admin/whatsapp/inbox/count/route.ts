import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';

export async function GET() {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const count = await prisma.whatsAppInboxItem.count({
        where: { status: 'OPEN' },
    });

    return NextResponse.json({ count });
}

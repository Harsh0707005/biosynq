import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';

export async function GET(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const status = req.nextUrl.searchParams.get('status') === 'RESOLVED' ? 'RESOLVED' : 'OPEN';

    const items = await prisma.whatsAppInboxItem.findMany({
        where: { status },
        include: {
            conversation: {
                select: { waPhoneNumber: true, user: { select: { name: true } } },
            },
        },
        orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
        take: 200,
    });

    return NextResponse.json({ items });
}

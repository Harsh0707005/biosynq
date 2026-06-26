import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma/db';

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
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(10, parseInt(searchParams.get('limit') || '50', 10)));
    const templateName = searchParams.get('templateName') || '';
    const status = searchParams.get('status') || '';

    const where: Record<string, unknown> = { direction: 'OUTBOUND' };
    if (templateName) where.templateName = templateName;
    if (status) where.status = status;

    const [total, messages] = await Promise.all([
        prisma.whatsAppMessage.count({ where }),
        prisma.whatsAppMessage.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
            select: {
                id: true,
                messageType: true,
                templateName: true,
                status: true,
                errorText: true,
                createdAt: true,
                conversation: {
                    select: {
                        waPhoneNumber: true,
                        user: { select: { id: true, name: true, phoneNumber: true } },
                    },
                },
            },
        }),
    ]);

    const rows = messages.map((m) => ({
        id: m.id,
        messageType: m.messageType,
        templateName: m.templateName ?? null,
        status: m.status,
        errorText: m.errorText ?? null,
        createdAt: m.createdAt.toISOString(),
        phone: m.conversation.waPhoneNumber,
        userName: m.conversation.user?.name ?? null,
        userId: m.conversation.user?.id ?? null,
    }));

    return NextResponse.json({ rows, total, page, limit, pages: Math.ceil(total / limit) });
}

import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';

export async function GET(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const sp = req.nextUrl.searchParams;
    const daysParam = sp.get('days');
    const days = [7, 14, 30].includes(Number(daysParam)) ? Number(daysParam) : 7;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const segment = sp.get('segment') ?? 'total';

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let where: Record<string, any> = { createdAt: { gte: since } };

    if (segment === 'intro_replied') {
        where = { ...where, messages: { some: { direction: 'INBOUND' } } };
    } else if (segment === 'q_started') {
        where = { ...where, onboardingCursor: { gt: 0 } };
    } else if (segment === 'q_completed') {
        where = { ...where, state: { in: ['awaiting_blood_report', 'completed'] } };
    } else if (segment === 'q_incomplete') {
        where = {
            ...where,
            onboardingCursor: { gt: 0 },
            state: { notIn: ['awaiting_blood_report', 'completed'] },
        };
    } else if (segment === 'lab_booked') {
        where = { ...where, userId: { not: null }, user: { bloodReports: { some: {} } } };
    } else if (segment.startsWith('state:')) {
        where = { ...where, state: segment.slice(6) };
    } else if (segment.startsWith('dropoff:')) {
        const cursor = parseInt(segment.slice(8), 10);
        where = {
            ...where,
            onboardingCursor: cursor,
            state: { notIn: ['awaiting_blood_report', 'completed'] },
        };
    } else if (segment.startsWith('template:')) {
        const templateName = segment.slice(9);
        where = {
            ...where,
            messages: { some: { messageType: 'template', templateName } },
        };
    } else if (segment.startsWith('delivery:')) {
        const status = segment.slice(9).toUpperCase();
        where = {
            ...where,
            messages: { some: { direction: 'OUTBOUND', status } },
        };
    }

    const conversations = await prisma.whatsAppConversation.findMany({
        where,
        include: { user: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 100,
    });

    const result = conversations.map((c) => ({
        id: c.id,
        waPhoneNumber: c.waPhoneNumber,
        userName: c.user?.name ?? null,
        state: c.state,
        onboardingCursor: c.onboardingCursor,
        createdAt: c.createdAt.toISOString(),
        lastInboundAt: c.lastInboundAt?.toISOString() ?? null,
    }));

    return NextResponse.json({ segment, days, total: result.length, conversations: result });
}

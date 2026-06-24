import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';
import { Prisma } from '@prisma/client';

export async function GET(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const sp = req.nextUrl.searchParams;
    const startDateParam = sp.get('startDate');
    const endDateParam = sp.get('endDate');
    const daysParam = sp.get('days');
    const segment = sp.get('segment') ?? 'total';

    let since: Date;
    let until: Date;

    if (startDateParam && endDateParam) {
        since = new Date(startDateParam);
        until = new Date(endDateParam + 'T23:59:59.999Z');
    } else {
        const presetDays = [7, 14, 30].includes(Number(daysParam)) ? Number(daysParam) : 7;
        until = new Date();
        since = new Date(until.getTime() - presetDays * 86_400_000);
    }

    const base: Prisma.WhatsAppConversationWhereInput = { createdAt: { gte: since, lte: until } };

    let where: Prisma.WhatsAppConversationWhereInput = base;

    if (segment === 'intro_replied') {
        where = { ...base, messages: { some: { direction: 'INBOUND' } } };
    } else if (segment === 'q_started') {
        where = { ...base, onboardingCursor: { gt: 0 } };
    } else if (segment === 'q_completed') {
        where = { ...base, state: { in: ['awaiting_blood_report', 'completed'] } };
    } else if (segment === 'q_incomplete') {
        where = {
            ...base,
            onboardingCursor: { gt: 0 },
            state: { notIn: ['awaiting_blood_report', 'completed'] },
        };
    } else if (segment === 'lab_booked') {
        where = { ...base, userId: { not: null }, user: { bloodReports: { some: {} } } };
    } else if (segment.startsWith('state:')) {
        where = { ...base, state: segment.slice(6) };
    } else if (segment.startsWith('dropoff:')) {
        const cursor = parseInt(segment.slice(8), 10);
        where = {
            ...base,
            onboardingCursor: cursor,
            state: { notIn: ['awaiting_blood_report', 'completed'] },
        };
    } else if (segment.startsWith('template:')) {
        const templateName = segment.slice(9);
        where = {
            ...base,
            messages: { some: { messageType: 'template', templateName } },
        };
    } else if (segment.startsWith('delivery:')) {
        const status = segment.slice(9).toUpperCase();
        where = {
            ...base,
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

    return NextResponse.json({ segment, total: result.length, conversations: result });
}

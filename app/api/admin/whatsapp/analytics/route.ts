import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';

export async function GET(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const sp = req.nextUrl.searchParams;
    const startDateParam = sp.get('startDate');
    const endDateParam = sp.get('endDate');
    const daysParam = sp.get('days');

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

    const days = Math.max(1, Math.ceil((until.getTime() - since.getTime()) / 86_400_000));

    // ── Pipeline ──────────────────────────────────────────────────────────────

    const [
        totalConversations,
        introReplied,
        qStarted,
        qCompletedCount,
        labBooked,
    ] = await Promise.all([
        prisma.whatsAppConversation.count({ where: { createdAt: { gte: since, lte: until } } }),
        prisma.whatsAppConversation.count({
            where: {
                createdAt: { gte: since, lte: until },
                messages: { some: { direction: 'INBOUND' } },
            },
        }),
        prisma.whatsAppConversation.count({
            where: { createdAt: { gte: since, lte: until }, onboardingCursor: { gt: 0 } },
        }),
        prisma.whatsAppConversation.count({
            where: {
                createdAt: { gte: since, lte: until },
                state: { in: ['awaiting_blood_report', 'completed'] },
            },
        }),
        prisma.whatsAppConversation.count({
            where: {
                createdAt: { gte: since, lte: until },
                userId: { not: null },
                user: { bloodReports: { some: {} } },
            },
        }),
    ]);

    const qCompleted = qCompletedCount;
    const qIncomplete = Math.max(0, qStarted - qCompleted);

    // ── Delivery ──────────────────────────────────────────────────────────────

    const outboundMessages = await prisma.whatsAppMessage.findMany({
        where: { direction: 'OUTBOUND', createdAt: { gte: since, lte: until } },
        select: { status: true },
    });

    const statusMap: Record<string, number> = {};
    for (const msg of outboundMessages) {
        statusMap[msg.status] = (statusMap[msg.status] ?? 0) + 1;
    }

    const outbound = outboundMessages.length;
    const read = statusMap['READ'] ?? 0;
    const delivered = statusMap['DELIVERED'] ?? 0;
    const sent = statusMap['SENT'] ?? 0;
    const failed = statusMap['FAILED'] ?? 0;

    const inbound = await prisma.whatsAppMessage.count({
        where: { direction: 'INBOUND', createdAt: { gte: since, lte: until } },
    });

    const delivery = { outbound, read, delivered, sent, failed, inbound };

    // ── Conversations by state ────────────────────────────────────────────────

    const stateGroups = await prisma.whatsAppConversation.groupBy({
        by: ['state'],
        where: { createdAt: { gte: since, lte: until } },
        _count: { state: true },
    });

    const conversationsByState = stateGroups.map((g) => ({
        state: g.state,
        count: g._count.state,
    }));

    // ── Drop-off by question ──────────────────────────────────────────────────

    const dropoffGroups = await prisma.whatsAppConversation.groupBy({
        by: ['onboardingCursor'],
        where: {
            createdAt: { gte: since, lte: until },
            onboardingCursor: { gt: 0 },
            state: { notIn: ['awaiting_blood_report', 'completed'] },
        },
        _count: { onboardingCursor: true },
        orderBy: { _count: { onboardingCursor: 'desc' } },
        take: 8,
    });

    const dropoffByQuestion = dropoffGroups.map((g) => ({
        cursor: g.onboardingCursor,
        count: g._count.onboardingCursor,
    }));

    // ── Dropped / ghosted users ───────────────────────────────────────────────

    const twelveHoursAgo = new Date(Date.now() - 12 * 60 * 60 * 1000);

    const droppedConversations = await prisma.whatsAppConversation.findMany({
        where: {
            createdAt: { gte: since, lte: until },
            state: { not: 'completed' },
            OR: [
                { lastInboundAt: { lt: twelveHoursAgo } },
                {
                    lastInboundAt: null,
                    createdAt: { lt: twelveHoursAgo },
                },
            ],
        },
        include: {
            user: { select: { name: true } },
            messages: {
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: { status: true, direction: true, contentText: true },
            },
        },
        orderBy: { createdAt: 'desc' },
        take: 8,
    });

    const now = Date.now();
    const droppedUsers = droppedConversations.map((c) => {
        const silentSince = c.lastInboundAt ?? c.createdAt;
        const hoursSilent = Math.floor((now - silentSince.getTime()) / (60 * 60 * 1000));
        return {
            id: c.id,
            waPhoneNumber: c.waPhoneNumber,
            state: c.state,
            userName: c.user?.name ?? null,
            hoursSilent,
            lastMessage: c.messages[0] ?? null,
        };
    });

    // ── Template usage ────────────────────────────────────────────────────────

    const templateGroups = await prisma.whatsAppMessage.groupBy({
        by: ['templateName'],
        where: {
            messageType: 'template',
            createdAt: { gte: since, lte: until },
            templateName: { not: null },
        },
        _count: { templateName: true },
        orderBy: { _count: { templateName: 'desc' } },
        take: 6,
    });

    const templateUsage = templateGroups.map((g) => ({
        templateName: g.templateName ?? '(unknown)',
        count: g._count.templateName,
    }));

    // ── Daily messages ────────────────────────────────────────────────────────

    const allMessages = await prisma.whatsAppMessage.findMany({
        where: { createdAt: { gte: since, lte: until } },
        select: { direction: true, createdAt: true },
    });

    const dailyMap: Record<string, { inbound: number; outbound: number }> = {};

    for (const msg of allMessages) {
        const dateStr = msg.createdAt.toISOString().slice(0, 10);
        if (!dailyMap[dateStr]) dailyMap[dateStr] = { inbound: 0, outbound: 0 };
        if (msg.direction === 'INBOUND') dailyMap[dateStr].inbound++;
        else dailyMap[dateStr].outbound++;
    }

    // Fill missing days
    const dailyMessages: Array<{ date: string; inbound: number; outbound: number }> = [];
    for (let d = 0; d < days; d++) {
        const date = new Date(since.getTime() + d * 24 * 60 * 60 * 1000);
        const dateStr = date.toISOString().slice(0, 10);
        dailyMessages.push({
            date: dateStr,
            inbound: dailyMap[dateStr]?.inbound ?? 0,
            outbound: dailyMap[dateStr]?.outbound ?? 0,
        });
    }

    dailyMessages.sort((a, b) => a.date.localeCompare(b.date));

    return NextResponse.json({
        days,
        startDate: since.toISOString().slice(0, 10),
        endDate: until.toISOString().slice(0, 10),
        pipeline: {
            totalConversations,
            introReplied,
            qStarted,
            qCompleted,
            qIncomplete,
            labBooked,
        },
        delivery,
        conversationsByState,
        dropoffByQuestion,
        droppedUsers,
        templateUsage,
        dailyMessages,
    });
}

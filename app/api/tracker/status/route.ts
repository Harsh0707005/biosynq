import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { getIstClock } from '@/lib/time/ist';

export async function GET(_req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const istToday = getIstClock().dateKey;
        const todayStart = new Date(`${istToday}T00:00:00+05:30`);
        const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

        const logToday = await prisma.supplementLog.findFirst({
            where: {
                userId: session.userId,
                OR: [
                    { dateKey: istToday, status: 'taken' },
                    {
                        medicineKey: null,
                        takenAt: { gte: todayStart, lt: tomorrowStart },
                    },
                ],
            },
        });

        const adherenceToday = await prisma.dailyAdherence.findUnique({
            where: {
                userId_dateKey: { userId: session.userId, dateKey: istToday },
            },
            select: { status: true, missedKeys: true },
        });

        const missed = Array.isArray(adherenceToday?.missedKeys)
            ? adherenceToday!.missedKeys
            : [];
        const takenToday =
            !!logToday || (adherenceToday?.status === 'finalized' && missed.length === 0);

        const allLogs = await prisma.supplementLog.findMany({
            where: { userId: session.userId },
            orderBy: { takenAt: 'desc' },
        });

        let streak = 0;
        if (allLogs.length > 0) {
            let cursorKey = istToday;
            const hasTakenToday = allLogs.some((log) => {
                if (log.dateKey) return log.dateKey === istToday && log.status === 'taken';
                return getIstClock(log.takenAt).dateKey === istToday;
            });

            if (!hasTakenToday && !takenToday) {
                const prev = new Date(`${istToday}T12:00:00+05:30`);
                prev.setTime(prev.getTime() - 24 * 60 * 60 * 1000);
                cursorKey = getIstClock(prev).dateKey;
            }

            const seenDays = new Set<string>();
            for (const log of allLogs) {
                const key = log.dateKey || getIstClock(log.takenAt).dateKey;
                if (seenDays.has(key)) continue;
                if (log.status === 'missed') continue;
                if (key === cursorKey) {
                    streak++;
                    seenDays.add(key);
                    const prev = new Date(`${cursorKey}T12:00:00+05:30`);
                    prev.setTime(prev.getTime() - 24 * 60 * 60 * 1000);
                    cursorKey = getIstClock(prev).dateKey;
                } else if (key < cursorKey) {
                    break;
                }
            }
        }

        return NextResponse.json({
            takenToday,
            streak,
        });
    } catch (error) {
        console.error('Tracker GET Error:', error);
        return NextResponse.json(
            {
                error: 'Internal Server Error',
                details: error instanceof Error ? error.message : 'Unknown error',
            },
            { status: 500 }
        );
    }
}

export async function POST(_req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const istToday = getIstClock().dateKey;
        const todayStart = new Date(`${istToday}T00:00:00+05:30`);
        const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

        const existing = await prisma.supplementLog.findFirst({
            where: {
                userId: session.userId,
                OR: [
                    { dateKey: istToday, medicineKey: null },
                    {
                        medicineKey: null,
                        takenAt: { gte: todayStart, lt: tomorrowStart },
                    },
                ],
            },
        });

        if (existing) {
            return NextResponse.json({ success: true, message: 'Already logged for today' });
        }

        await prisma.supplementLog.create({
            data: {
                userId: session.userId,
                dateKey: istToday,
                takenAt: todayStart,
                status: 'taken',
            },
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Tracker POST Error:', error);
        return NextResponse.json(
            {
                error: 'Internal Server Error',
                details: error instanceof Error ? error.message : 'Unknown error',
            },
            { status: 500 }
        );
    }
}

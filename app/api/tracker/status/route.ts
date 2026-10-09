import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { getIstClock } from '@/lib/time/ist';
import { addDays, startKeyOf, trackerPosition } from '@/lib/tracker/skipDays';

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

        const [trackerUser, skipRows] = await Promise.all([
            prisma.user.findUnique({ where: { id: session.userId }, select: { day1StartDate: true } }),
            prisma.trackerSkip.findMany({ where: { userId: session.userId }, select: { dateKey: true } }),
        ]);
        const skips = new Set(skipRows.map((r) => r.dateKey));
        // A skipped day neither counts nor breaks the streak.
        const prevKey = (key: string) => {
            let k = addDays(key, -1);
            while (skips.has(k)) k = addDays(k, -1);
            return k;
        };
        const position = trackerUser?.day1StartDate
            ? trackerPosition(startKeyOf(trackerUser.day1StartDate), skips, istToday)
            : null;

        const allLogs = await prisma.supplementLog.findMany({
            where: { userId: session.userId },
            orderBy: { takenAt: 'desc' },
        });

        let streak = 0;
        if (allLogs.length > 0) {
            let cursorKey = skips.has(istToday) ? prevKey(istToday) : istToday;
            const hasTakenToday = allLogs.some((log) => {
                if (log.dateKey) return log.dateKey === istToday && log.status === 'taken';
                return getIstClock(log.takenAt).dateKey === istToday;
            });

            if (!hasTakenToday && !takenToday && !skips.has(istToday)) {
                cursorKey = prevKey(istToday);
            }

            const seenDays = new Set<string>();
            for (const log of allLogs) {
                const key = log.dateKey || getIstClock(log.takenAt).dateKey;
                if (seenDays.has(key)) continue;
                if (log.status === 'missed') continue;
                if (key === cursorKey) {
                    streak++;
                    seenDays.add(key);
                    cursorKey = prevKey(cursorKey);
                } else if (key < cursorKey) {
                    break;
                }
            }
        }

        return NextResponse.json({
            takenToday,
            streak,
            currentDay: position?.dayInCycle ?? null,
            todaySkipped: position?.todaySkipped ?? false,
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

        const skippedToday = await prisma.trackerSkip.findUnique({
            where: { userId_dateKey: { userId: session.userId, dateKey: istToday } },
            select: { id: true },
        });
        if (skippedToday) {
            return NextResponse.json({ error: 'Today is marked as skipped.' }, { status: 409 });
        }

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

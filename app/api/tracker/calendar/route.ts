import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { getIstClock } from '@/lib/time/ist';
import {
    TRACKER_CYCLE_DAYS,
    addDays,
    dateKeyForRunningDay,
    startKeyOf,
    trackerPosition,
} from '@/lib/tracker/skipDays';

async function loadTracker(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { day1StartDate: true } });
    if (!user) return { error: 'User not found' as const };
    if (!user.day1StartDate) return { started: false as const };

    const startKey = startKeyOf(user.day1StartDate);
    const skipRows = await prisma.trackerSkip.findMany({ where: { userId }, select: { dateKey: true } });
    const skips = new Set(skipRows.map((r) => r.dateKey));
    const todayKey = getIstClock().dateKey;
    return { started: true as const, startKey, skips, todayKey, position: trackerPosition(startKey, skips, todayKey) };
}

export async function GET(_req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const tracker = await loadTracker(session.userId);
        if ('error' in tracker) return NextResponse.json({ error: tracker.error }, { status: 404 });
        if (!tracker.started) return NextResponse.json({ started: false, days: [], currentDay: 0 });

        const { startKey, skips, todayKey, position } = tracker;
        const logs = await prisma.supplementLog.findMany({
            where: { userId: session.userId },
            select: { dateKey: true, takenAt: true, status: true },
        });
        const takenKeys = new Set(
            logs.filter((l) => l.status !== 'missed').map((l) => l.dateKey || getIstClock(l.takenAt).dateKey),
        );

        const base = position.cycle * TRACKER_CYCLE_DAYS;
        const days = Array.from({ length: TRACKER_CYCLE_DAYS }, (_, i) => {
            const dateKey = dateKeyForRunningDay(startKey, skips, base + i + 1);
            const taken = takenKeys.has(dateKey);
            return { day: i + 1, dateKey, taken, missed: dateKey < todayKey && !taken };
        });

        const lastDate = days[days.length - 1]!.dateKey;
        const skippedDates = [...skips].filter((k) => k >= startKey && k <= addDays(lastDate, 1)).sort();

        return NextResponse.json({
            started: true,
            days,
            currentDay: position.dayInCycle,
            todaySkipped: position.todaySkipped,
            skippedDates,
        });
    } catch (error) {
        console.error('Calendar GET Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const { day, taken } = await req.json();
        if (typeof day !== 'number' || day < 1 || day > TRACKER_CYCLE_DAYS) {
            return NextResponse.json({ error: 'Invalid day' }, { status: 400 });
        }

        const tracker = await loadTracker(session.userId);
        if ('error' in tracker) return NextResponse.json({ error: tracker.error }, { status: 404 });
        if (!tracker.started) return NextResponse.json({ error: 'Day 1 has not started yet' }, { status: 400 });

        const { startKey, skips, position } = tracker;
        const dateKey = dateKeyForRunningDay(startKey, skips, position.cycle * TRACKER_CYCLE_DAYS + day);
        const dayStart = new Date(`${dateKey}T00:00:00+05:30`);
        const dayEnd = new Date(`${addDays(dateKey, 1)}T00:00:00+05:30`);

        if (taken) {
            const existing = await prisma.supplementLog.findFirst({
                where: {
                    userId: session.userId,
                    OR: [{ dateKey }, { dateKey: null, takenAt: { gte: dayStart, lt: dayEnd } }],
                },
            });
            if (!existing) {
                await prisma.supplementLog.create({
                    data: { userId: session.userId, dateKey, takenAt: dayStart, status: 'taken' },
                });
            }
        } else {
            await prisma.supplementLog.deleteMany({
                where: {
                    userId: session.userId,
                    OR: [{ dateKey }, { dateKey: null, takenAt: { gte: dayStart, lt: dayEnd } }],
                },
            });
        }
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Calendar POST Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

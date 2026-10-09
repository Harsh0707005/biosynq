import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { getIstClock } from '@/lib/time/ist';
import { addDays, isDateKey, startKeyOf } from '@/lib/tracker/skipDays';

/**
 * Mark a day on the tracker as skipped (or bring it back). A skipped day is not a tracker day, so
 * every day after it moves back by one calendar day.
 */
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const body = await req.json().catch(() => ({}));
        const skipped = body.skipped !== false;
        const dateKey: unknown = body.dateKey;
        if (!isDateKey(dateKey)) return NextResponse.json({ error: 'Invalid date' }, { status: 400 });

        const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { day1StartDate: true },
        });
        if (!user?.day1StartDate) {
            return NextResponse.json({ error: 'Day 1 has not started yet' }, { status: 400 });
        }
        const todayKey = getIstClock().dateKey;
        if (dateKey < startKeyOf(user.day1StartDate) || dateKey > addDays(todayKey, 45)) {
            return NextResponse.json({ error: 'That day is outside your tracker.' }, { status: 400 });
        }

        if (skipped) {
            await prisma.trackerSkip.upsert({
                where: { userId_dateKey: { userId: session.userId, dateKey } },
                create: { userId: session.userId, dateKey },
                update: {},
            });
            // A skipped day has nothing taken on it.
            await prisma.supplementLog.deleteMany({
                where: {
                    userId: session.userId,
                    OR: [
                        { dateKey },
                        {
                            dateKey: null,
                            takenAt: {
                                gte: new Date(`${dateKey}T00:00:00+05:30`),
                                lt: new Date(`${addDays(dateKey, 1)}T00:00:00+05:30`),
                            },
                        },
                    ],
                },
            });
        } else {
            await prisma.trackerSkip.deleteMany({ where: { userId: session.userId, dateKey } });
        }
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Tracker skip error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

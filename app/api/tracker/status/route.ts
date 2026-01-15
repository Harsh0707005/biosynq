import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

export async function GET(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Check if taken today
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        const logToday = await prisma.supplementLog.findFirst({
            where: {
                userId: session.userId,
                takenAt: {
                    gte: today,
                    lt: tomorrow,
                },
            },
        });

        // Calculate Streak (Simplified: Count consecutive days backwards from today/yesterday)
        // For MVP, just counting total logs or basic streak logic
        // Let's do a robust query: find all logs, order by date desc
        const allLogs = await prisma.supplementLog.findMany({
            where: { userId: session.userId },
            orderBy: { takenAt: 'desc' },
        });

        let streak = 0;
        if (allLogs.length > 0) {
            let currentDate = new Date();
            currentDate.setHours(0, 0, 0, 0);

            // Check if user took today to start streak count, otherwise start from yesterday
            const hasTakenToday = allLogs.some(log => {
                const logDate = new Date(log.takenAt);
                logDate.setHours(0, 0, 0, 0);
                return logDate.getTime() === currentDate.getTime();
            });

            if (!hasTakenToday) {
                // If not taken today, check if taken yesterday to maintain streak
                currentDate.setDate(currentDate.getDate() - 1);
            }

            for (const log of allLogs) {
                const logDate = new Date(log.takenAt);
                logDate.setHours(0, 0, 0, 0);

                if (logDate.getTime() === currentDate.getTime()) {
                    streak++;
                    currentDate.setDate(currentDate.getDate() - 1); // Move back one day
                } else if (logDate.getTime() < currentDate.getTime()) {
                    // Gap found
                    break;
                }
                // If multiple entries on same day, ignore duplicates for streak
            }
        }

        return NextResponse.json({
            takenToday: !!logToday,
            streak,
        });

    } catch (error) {
        console.error('Tracker GET Error:', error);
        return NextResponse.json({ 
            error: 'Internal Server Error',
            details: error instanceof Error ? error.message : 'Unknown error'
        }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Check if already taken today
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        const existing = await prisma.supplementLog.findFirst({
            where: {
                userId: session.userId,
                takenAt: {
                    gte: today,
                    lt: tomorrow,
                },
            },
        });

        if (existing) {
            return NextResponse.json({ success: true, message: 'Already logged for today' });
        }

        await prisma.supplementLog.create({
            data: {
                userId: session.userId,
            },
        });

        return NextResponse.json({ success: true });

    } catch (error) {
        console.error('Tracker POST Error:', error);
        return NextResponse.json({ 
            error: 'Internal Server Error',
            details: error instanceof Error ? error.message : 'Unknown error'
        }, { status: 500 });
    }
}

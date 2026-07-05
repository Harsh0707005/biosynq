import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

export async function GET(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Get all supplement logs for the user
        const logs = await prisma.supplementLog.findMany({
            where: { userId: session.userId },
            orderBy: { takenAt: 'desc' },
        });

        // Get the user-chosen Day 1 start date to calculate current cycle
        const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { day1StartDate: true },
        });

        if (!user) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        if (!user.day1StartDate) {
            return NextResponse.json({ started: false, days: [], currentDay: 0 });
        }

        // Calculate which day of the 30-day cycle we're on
        const enrollmentDate = new Date(user.day1StartDate);
        enrollmentDate.setHours(0, 0, 0, 0);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const diffTime = today.getTime() - enrollmentDate.getTime();
        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
        const currentCycleDay = (diffDays % 30) + 1;

        // Create 30-day calendar array
        const days = Array.from({ length: 30 }, (_, i) => {
            const day = i + 1;
            // Check if this day was taken in the current cycle
            const dayTaken = logs.some(log => {
                const logDate = new Date(log.takenAt);
                logDate.setHours(0, 0, 0, 0);
                const logDay = Math.floor((logDate.getTime() - enrollmentDate.getTime()) / (1000 * 60 * 60 * 24)) % 30 + 1;
                return logDay === day;
            });

            // Mark as missed if it's a past day and not taken
            const missed = day < currentCycleDay && !dayTaken;

            return {
                day,
                taken: dayTaken,
                missed,
            };
        });

        return NextResponse.json({ started: true, days, currentDay: currentCycleDay });

    } catch (error) {
        console.error('Calendar GET Error:', error);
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

        const { day, taken } = await req.json();

        if (typeof day !== 'number' || day < 1 || day > 30) {
            return NextResponse.json({ error: 'Invalid day' }, { status: 400 });
        }

        // Get the user-chosen Day 1 start date
        const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { day1StartDate: true },
        });

        if (!user) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        if (!user.day1StartDate) {
            return NextResponse.json({ error: 'Day 1 has not started yet' }, { status: 400 });
        }

        const enrollmentDate = new Date(user.day1StartDate);
        enrollmentDate.setHours(0, 0, 0, 0);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const diffTime = today.getTime() - enrollmentDate.getTime();
        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
        const currentCycle = Math.floor(diffDays / 30);
        
        // Calculate target date for the specific day in the current cycle
        const targetDate = new Date(enrollmentDate);
        targetDate.setDate(targetDate.getDate() + (currentCycle * 30) + (day - 1));
        
        // Create date range for the target day (create new objects to avoid mutation)
        const dayStart = new Date(targetDate);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(targetDate);
        dayEnd.setHours(23, 59, 59, 999);

        if (taken) {
            // Check if already logged for this day
            const existing = await prisma.supplementLog.findFirst({
                where: {
                    userId: session.userId,
                    takenAt: {
                        gte: dayStart,
                        lte: dayEnd,
                    },
                },
            });

            if (!existing) {
                await prisma.supplementLog.create({
                    data: {
                        userId: session.userId,
                        takenAt: dayStart, // Use dayStart to ensure consistent time
                    },
                });
            }
        } else {
            // Remove log for this day
            await prisma.supplementLog.deleteMany({
                where: {
                    userId: session.userId,
                    takenAt: {
                        gte: dayStart,
                        lte: dayEnd,
                    },
                },
            });
        }

        return NextResponse.json({ success: true });

    } catch (error) {
        console.error('Calendar POST Error:', error);
        return NextResponse.json({ 
            error: 'Internal Server Error',
            details: error instanceof Error ? error.message : 'Unknown error'
        }, { status: 500 });
    }
}


import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

// User-driven start of the 30-day cycle — "start today" or a backdated pick, never a
// future date and never auto-derived from account creation or kit release.
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json().catch(() => ({}));
        const dateInput = typeof body?.date === 'string' ? body.date : null;

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        let startDate = today;
        if (dateInput) {
            const parsed = new Date(dateInput);
            if (Number.isNaN(parsed.getTime())) {
                return NextResponse.json({ error: 'Invalid date' }, { status: 400 });
            }
            parsed.setHours(0, 0, 0, 0);
            if (parsed.getTime() > today.getTime()) {
                return NextResponse.json({ error: 'Start date cannot be in the future' }, { status: 400 });
            }
            startDate = parsed;
        }

        await prisma.user.update({
            where: { id: session.userId },
            data: { day1StartDate: startDate },
        });

        return NextResponse.json({ success: true, day1StartDate: startDate.toISOString() });
    } catch (error) {
        console.error('Day1 start POST Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

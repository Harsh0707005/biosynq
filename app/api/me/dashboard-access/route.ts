import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { RELEASED_IPD_STATES } from '@/lib/ipd/pickLatestReleasedIpd';

/** Whether this person has a plan released to them, which is what opens the dashboard. */
export async function GET() {
    const session = await getSession();
    if (!session?.userId) return NextResponse.json({ allowed: false });
    const released = await prisma.iPD.findFirst({
        where: { userId: session.userId, state: { in: RELEASED_IPD_STATES } },
        select: { id: true },
    });
    return NextResponse.json({ allowed: Boolean(released) });
}

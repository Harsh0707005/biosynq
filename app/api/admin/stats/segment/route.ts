import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import {
    deriveUserLastStep,
    isLastStepKey,
    lastStepUserSelect,
} from '@/lib/journey/lastStepSegments';
import { JOURNEY_STATUS_LABELS } from '@/lib/journey/userJourneyStatus';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

export interface SegmentUser {
    id: string;
    name: string;
    phoneNumber: string;
    email: string | null;
    uvPatientId: string | null;
    status: string;
    statusLabel: string;
    /** When the user reached this step (or signup date for the "all users" segment). */
    reachedAt: string;
    createdAt: string;
}

/** `all` = no recency filter; `day` / `week` mirror the card's "+N last day / 7 days". */
type Range = 'all' | 'day' | 'week';

export async function GET(req: NextRequest) {
    const cookieStore = await cookies();
    if (!isAdminAuthed(cookieStore.get(COOKIE_NAME)?.value)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const sp = req.nextUrl.searchParams;
    const segment = sp.get('segment') ?? 'users';
    const rangeParam = sp.get('range');
    const range: Range = rangeParam === 'day' || rangeParam === 'week' ? rangeParam : 'all';

    if (segment !== 'users' && !isLastStepKey(segment)) {
        return NextResponse.json({ error: 'Unknown segment' }, { status: 400 });
    }

    const now = Date.now();
    const cutoff =
        range === 'day' ? now - 24 * 60 * 60 * 1000
        : range === 'week' ? now - 7 * 24 * 60 * 60 * 1000
        : null;

    const users = await prisma.user.findMany({ select: lastStepUserSelect });

    const rows: SegmentUser[] = [];
    for (const user of users) {
        const { status, key, reachedAt } = deriveUserLastStep(user);

        // The "Total Users" card counts every user by signup date; last-step cards
        // count users sitting in that bucket, dated by when they got there.
        const inSegment = segment === 'users' ? true : key === segment;
        if (!inSegment) continue;

        const at = segment === 'users' ? user.createdAt : reachedAt;
        if (cutoff !== null && at.getTime() < cutoff) continue;

        rows.push({
            id: user.id,
            name: user.name,
            phoneNumber: user.phoneNumber,
            email: user.email,
            uvPatientId: user.uvPatientId,
            status,
            statusLabel: JOURNEY_STATUS_LABELS[status],
            reachedAt: at.toISOString(),
            createdAt: user.createdAt.toISOString(),
        });
    }

    rows.sort((a, b) => b.reachedAt.localeCompare(a.reachedAt));

    return NextResponse.json({ segment, range, total: rows.length, users: rows });
}

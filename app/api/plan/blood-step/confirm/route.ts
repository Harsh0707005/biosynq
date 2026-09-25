import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { parseStoredMarkerCheck } from '@/lib/blood-report/requiredMarkers';
import { getPlanBloodStep } from '@/lib/plan/bloodStep';

/**
 * Go ahead with a report we flagged: one that is older than we recommend, or that carries a
 * name we could not match to the account. The person decides; this records that they did.
 */
export async function POST() {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const report = await prisma.bloodReport.findFirst({
            where: { userId: session.userId, reportType: 'uploaded', status: { not: 'cancelled' } },
            orderBy: { createdAt: 'desc' },
            select: { id: true, markerCheck: true },
        });

        const check = parseStoredMarkerCheck(report?.markerCheck);
        if (!report || !check) {
            return NextResponse.json(
                { error: 'There is no checked report to confirm.' },
                { status: 404 },
            );
        }
        if (!check.ok) {
            // Nothing to confirm: a report missing markers cannot be used whatever they say.
            return NextResponse.json(
                { error: 'This report is missing markers your plan needs.' },
                { status: 409 },
            );
        }

        await prisma.bloodReport.update({
            where: { id: report.id },
            data: {
                markerCheck: {
                    ...check,
                    confirmedAt: new Date().toISOString(),
                } as unknown as Prisma.InputJsonValue,
            },
        });

        return NextResponse.json({
            success: true,
            step: await getPlanBloodStep(session.userId),
        });
    } catch (error) {
        console.error('[plan/blood-step/confirm]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

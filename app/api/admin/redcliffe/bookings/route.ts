import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import { isRedcliffeConfigured, redcliffeHosts } from '@/lib/redcliffe/client';

/**
 * Recent home collections, with what Redcliffe did or did not do about each.
 *
 * Also reports whether this environment is configured at all, so the screen can say "no key"
 * rather than showing an empty list that looks like "no bookings".
 */
export async function GET(req: NextRequest) {
    if (!(await getAdminSession())) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const onlyFailed = req.nextUrl.searchParams.get('failed') === '1';

    const rows = await prisma.bloodReport.findMany({
        where: onlyFailed
            ? { redcliffeError: { not: null }, redcliffeBookingId: null }
            : { OR: [{ redcliffeBookingId: { not: null } }, { redcliffeError: { not: null } }, { requestedDate: { not: null } }] },
        select: {
            id: true,
            status: true,
            requestedDate: true,
            requestedTime: true,
            collectionCity: true,
            collectionPincode: true,
            redcliffeBookingId: true,
            redcliffeStatus: true,
            redcliffeError: true,
            createdAt: true,
            user: { select: { id: true, name: true, phoneNumber: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
    });

    return NextResponse.json({
        configured: isRedcliffeConfigured(),
        host: redcliffeHosts()[0] ?? null,
        packagesSet: Boolean((process.env.REDCLIFFE_PACKAGE_CODES ?? '').trim()),
        bookings: rows,
    });
}

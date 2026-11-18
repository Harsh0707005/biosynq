import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import { isRedcliffeConfigured } from '@/lib/redcliffe/client';
import { bookRedcliffeCollection } from '@/lib/redcliffe/bookCollection';
import { slotStartToDate } from '@/lib/time/ist';

/** A booking that is still live, so a second one for the same person would send two phlebotomists. */
const ACTIVE_STATUSES = ['pending', 'scheduled', 'sample_collected', 'processing'];

/**
 * Books a Redcliffe home collection by hand, from the admin panel.
 *
 * Unlike the customer route this does not look at payment at all: ops books on behalf of
 * someone, and whether they have paid is a separate question answered elsewhere. The lab call
 * runs inline rather than in an `after()` block, because the whole point of the screen is that
 * the admin sees what Redcliffe said.
 *
 * Two shapes:
 *   { bloodReportId }  — retry the lab booking for a collection we already recorded
 *   { userId, ... }    — record a new collection and book it
 */
export async function POST(req: NextRequest) {
    if (!(await getAdminSession())) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!isRedcliffeConfigured()) {
        return NextResponse.json(
            { error: 'Redcliffe is not configured on this environment (REDCLIFFE_API_KEY / REDCLIFFE_API_HOST).' },
            { status: 503 },
        );
    }

    const body = await req.json().catch(() => ({}));

    // --- Retry an existing collection -------------------------------------------------
    if (typeof body?.bloodReportId === 'string' && body.bloodReportId.trim()) {
        const id = body.bloodReportId.trim();
        const existing = await prisma.bloodReport.findUnique({ where: { id }, select: { id: true } });
        if (!existing) {
            return NextResponse.json({ error: 'That blood report does not exist.' }, { status: 404 });
        }
        const outcome = await bookRedcliffeCollection(id);
        return NextResponse.json({ outcome, report: await reportView(id) }, { status: outcome.ok ? 200 : 422 });
    }

    // --- Record a new collection and book it ------------------------------------------
    const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
    const address = typeof body?.address === 'string' ? body.address.trim() : '';
    const mainAddress = typeof body?.mainAddress === 'string' ? body.mainAddress.trim() : '';
    const city = typeof body?.city === 'string' ? body.city.trim() : '';
    const state = typeof body?.state === 'string' ? body.state.trim() : '';
    const pincode = typeof body?.pincode === 'string' ? body.pincode.trim() : '';
    const date = typeof body?.date === 'string' ? body.date.trim() : '';
    const time = typeof body?.time === 'string' ? body.time.trim() : '';
    const force = body?.force === true;

    if (!userId) return NextResponse.json({ error: 'Pick a customer first.' }, { status: 400 });
    if (!address) return NextResponse.json({ error: 'A collection address is needed.' }, { status: 400 });
    if (!city) return NextResponse.json({ error: 'A city is needed.' }, { status: 400 });
    if (!state) return NextResponse.json({ error: 'A state is needed.' }, { status: 400 });
    if (!/^\d{6}$/.test(pincode)) return NextResponse.json({ error: 'A valid 6-digit pincode is needed.' }, { status: 400 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: 'A collection date is needed.' }, { status: 400 });
    if (!time) return NextResponse.json({ error: 'A collection slot is needed.' }, { status: 400 });

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true } });
    if (!user) return NextResponse.json({ error: 'That customer does not exist.' }, { status: 404 });

    // Two live collections for one person means two phlebotomists and two bills, so it takes a
    // deliberate second click rather than happening by accident.
    if (!force) {
        const clash = await prisma.bloodReport.findFirst({
            where: { userId, status: { in: ACTIVE_STATUSES } },
            select: { id: true, status: true, requestedDate: true, requestedTime: true },
            orderBy: { createdAt: 'desc' },
        });
        if (clash) {
            return NextResponse.json(
                {
                    error: 'This customer already has a live collection.',
                    code: 'ACTIVE_BOOKING_EXISTS',
                    clash,
                },
                { status: 409 },
            );
        }
    }

    const appointmentId = `APT_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const created = await prisma.bloodReport.create({
        data: {
            userId,
            // Kept as 'thyrocare' because that is what the rest of the admin panel filters and
            // labels on for a lab collection. The Redcliffe columns say who actually has it.
            reportType: 'thyrocare',
            status: 'scheduled',
            appointmentId,
            appointmentDate: slotStartToDate(date, time),
            notes: [
                'Booked by admin (Redcliffe home collection)',
                `Address: ${address}`,
                `Requested date: ${date}`,
                `Requested time: ${time}`,
            ].join('\n'),
            paymentType: 'prepaid',
            collectionAddress: address,
            collectionMainAddress: mainAddress || null,
            collectionCity: city,
            collectionState: state,
            collectionPincode: pincode,
            requestedDate: date,
            requestedTime: time,
        },
    });

    const outcome = await bookRedcliffeCollection(created.id);
    return NextResponse.json(
        { outcome, report: await reportView(created.id) },
        // The collection is recorded either way; 207 says the row exists but the lab refused it.
        { status: outcome.ok ? 200 : 207 },
    );
}

async function reportView(id: string) {
    return prisma.bloodReport.findUnique({
        where: { id },
        select: {
            id: true,
            status: true,
            requestedDate: true,
            requestedTime: true,
            collectionAddress: true,
            collectionCity: true,
            collectionPincode: true,
            redcliffeBookingId: true,
            redcliffeStatus: true,
            redcliffeSlotId: true,
            redcliffeError: true,
            createdAt: true,
            user: { select: { id: true, name: true, phoneNumber: true } },
        },
    });
}

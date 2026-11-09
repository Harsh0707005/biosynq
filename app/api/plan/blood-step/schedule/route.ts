import { NextRequest, NextResponse, after } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { notifyAdminsBloodTestScheduled } from '@/lib/whatsapp/journey/adminMessages';
import {
    isBloodTestDateBlocked,
    parseBookingDateToIstKey,
    slotStartToDate,
} from '@/lib/time/ist';
import { getPlanBloodStep } from '@/lib/plan/bloodStep';
import { formatInr } from '@/lib/plan/pricing';
import { bookRedcliffeCollection } from '@/lib/redcliffe/bookCollection';
import { isRedcliffeConfigured } from '@/lib/redcliffe/client';

/**
 * Book the home collection for someone who has paid for it: either at checkout, or as a top-up
 * after their own report came up short.
 *
 * The plan flow needs its own route because the old booking route refused anyone who has ever
 * uploaded a report, and here a turned-down upload is exactly why they are booking.
 */
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const step = await getPlanBloodStep(session.userId);
        if (!step.paid) {
            return NextResponse.json({ error: 'Complete your payment first.' }, { status: 402 });
        }
        if (step.status === 'scheduled') {
            return NextResponse.json({ error: 'You already have a collection booked.' }, { status: 409 });
        }
        if (!step.collectionPaid) {
            return NextResponse.json(
                {
                    error: `Home collection costs ${formatInr(step.topUpAmount)}. Please pay for it first.`,
                    code: 'COLLECTION_NOT_PAID',
                    amount: step.topUpAmount,
                },
                { status: 402 },
            );
        }

        const body = await req.json().catch(() => ({}));
        const { date, time, address, mainAddress, city, state, pincode } = body ?? {};

        if (!date || !time || !address) {
            return NextResponse.json(
                { error: 'Address, date and time are all needed.' },
                { status: 400 },
            );
        }
        // The courier route and the lab both need these; an address without them cannot be served.
        if (typeof city !== 'string' || !city.trim()) {
            return NextResponse.json({ error: 'Please add your city.' }, { status: 400 });
        }
        if (typeof state !== 'string' || !state.trim()) {
            return NextResponse.json({ error: 'Please add your state.' }, { status: 400 });
        }
        if (typeof pincode !== 'string' || !/^\d{6}$/.test(pincode.trim())) {
            return NextResponse.json({ error: 'Please add a valid 6-digit pincode.' }, { status: 400 });
        }

        const slotDateKey = parseBookingDateToIstKey(String(date));
        if (!slotDateKey) {
            return NextResponse.json({ error: 'Invalid date' }, { status: 400 });
        }
        // After 20:00 IST the whole of the next IST day is closed for collection.
        if (isBloodTestDateBlocked(slotDateKey)) {
            return NextResponse.json(
                {
                    error: 'Home collection for tomorrow closes at 8:00 PM IST. Please choose a later date.',
                },
                { status: 400 },
            );
        }

        const scheduledDateTime = slotStartToDate(slotDateKey, String(time));

        // Their own report is being replaced by the collection, so it stops standing in the way.
        if (step.report && step.report.reportType === 'uploaded') {
            await prisma.bloodReport.update({
                where: { id: step.report.id },
                data: {
                    status: 'cancelled',
                    notes: 'Superseded by a home collection after the marker check',
                },
            });
        }

        const appointmentId = `APT_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        const notes = [
            'Plan checkout booking',
            `Address: ${String(address).trim()}`,
            `Requested date: ${slotDateKey}`,
            `Requested time: ${time}`,
        ].join('\n');

        const created = await prisma.bloodReport.create({
            data: {
                userId: session.userId,
                reportType: 'thyrocare',
                status: 'scheduled',
                appointmentId,
                appointmentDate: scheduledDateTime,
                notes,
                paymentType: 'prepaid',
                collectionAddress: String(address).trim(),
                collectionMainAddress:
                    typeof mainAddress === 'string' && mainAddress.trim() ? mainAddress.trim() : null,
                collectionCity: typeof city === 'string' && city.trim() ? city.trim() : null,
                collectionState: typeof state === 'string' && state.trim() ? state.trim() : null,
                collectionPincode: typeof pincode === 'string' && pincode.trim() ? pincode.trim() : null,
                requestedDate: slotDateKey,
                requestedTime: String(time),
            },
        });

        // Keep the profile in step with what they used here, so a changed address is what the
        // delivery form starts from later.
        await prisma.user
            .update({
                where: { id: session.userId },
                data: {
                    addressLine: String(address).trim(),
                    addressCity: city.trim(),
                    addressState: state.trim(),
                    addressPincode: pincode.trim(),
                },
            })
            .catch((err) => console.error('[plan/blood-step/schedule] profile update failed:', err));

        const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { name: true, phoneNumber: true, whatsappNumber: true },
        });
        const fullAddress = [
            String(address).trim(),
            typeof mainAddress === 'string' ? mainAddress.trim() : '',
            typeof city === 'string' ? city.trim() : '',
            typeof state === 'string' ? state.trim() : '',
            typeof pincode === 'string' ? pincode.trim() : '',
        ]
            .filter(Boolean)
            .join(', ');

        // The lab booking happens after the collection is already recorded and the customer
        // has their confirmation. If Redcliffe refuses — unserviceable area, no slot left — the
        // reason lands on the report for ops to pick up, rather than failing a request for a
        // collection the customer has already paid for.
        if (isRedcliffeConfigured()) {
            after(async () => {
                const outcome = await bookRedcliffeCollection(created.id);
                if (!outcome.ok) {
                    console.warn(
                        '[plan/blood-step/schedule] Redcliffe booking not placed',
                        JSON.stringify({ bloodReportId: created.id, reason: outcome.reason, retryable: outcome.retryable }),
                    );
                }
            });
        }

        void notifyAdminsBloodTestScheduled({
            userId: session.userId,
            patientName: user?.name || 'Unknown patient',
            patientPhone: user?.phoneNumber || user?.whatsappNumber || null,
            date: slotDateKey,
            time: String(time),
            address: fullAddress,
            paymentType: 'Prepaid',
        });

        return NextResponse.json({
            success: true,
            appointmentId: created.appointmentId,
            scheduledFor: `${slotDateKey} at ${time}`,
            step: await getPlanBloodStep(session.userId),
        });
    } catch (error) {
        console.error('[plan/blood-step/schedule]', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

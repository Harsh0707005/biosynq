/**
 * Booking a customer's home collection with Redcliffe, from the BloodReport we already hold.
 *
 * This is deliberately separate from the route that creates the BloodReport. A collection is
 * booked in our database first and sent to Redcliffe after, so a failure on their side leaves
 * us with a scheduled collection an admin can chase rather than a customer who paid and got
 * nothing. The lab booking is an enrichment of a record that already exists.
 *
 * The sequence matters, because their create call does not produce a booking anyone turns up
 * for — it holds a slot for thirty minutes:
 *
 *   1. resolve the address to coordinates on their map
 *   2. find a slot id for the day and that point
 *   3. create — this is the thirty-minute hold
 *   4. confirm — this is the booking
 *
 * If step 4 is skipped or fails, the hold lapses silently and nobody is told. That is the
 * failure this module exists to make impossible to introduce by accident.
 */

import { prisma } from '@/lib/prisma/db';
import { logAppError } from '@/lib/logging/appErrorLog';
import { getIstClock } from '@/lib/time/ist';
import { isRedcliffeConfigured, RedcliffeApiError } from '@/lib/redcliffe/client';
import { resolveCoordinates, isLocationServiceable } from '@/lib/redcliffe/location';
import { listSlots, pickSlot } from '@/lib/redcliffe/slots';
import {
    confirmBooking,
    createBooking,
    sanitiseCustomerName,
    toIndianMobile,
} from '@/lib/redcliffe/booking';

/** Redcliffe package codes to book, comma separated. Different between staging and production. */
function packageCodes(): string[] {
    return (process.env.REDCLIFFE_PACKAGE_CODES ?? '')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
}

export type BookCollectionOutcome =
    | { ok: true; bookingId: number; slotId: number; duplicate: boolean }
    | { ok: false; reason: string; retryable: boolean };

/**
 * Books the collection for one BloodReport and records the result on it.
 *
 * Never throws: a lab booking that fails must not take down the request that scheduled the
 * collection. The reason is stored on the report so ops can see why it needs a hand.
 */
export async function bookRedcliffeCollection(bloodReportId: string): Promise<BookCollectionOutcome> {
    if (!isRedcliffeConfigured()) {
        return { ok: false, reason: 'Redcliffe is not configured', retryable: false };
    }
    const codes = packageCodes();
    if (codes.length === 0) {
        return { ok: false, reason: 'REDCLIFFE_PACKAGE_CODES is not set', retryable: false };
    }

    const report = await prisma.bloodReport.findUnique({
        where: { id: bloodReportId },
        include: {
            user: {
                select: {
                    name: true,
                    email: true,
                    phoneNumber: true,
                    whatsappNumber: true,
                    age: true,
                    gender: true,
                },
            },
        },
    });
    if (!report) return { ok: false, reason: 'Blood report not found', retryable: false };
    if (report.redcliffeBookingId) {
        return { ok: true, bookingId: report.redcliffeBookingId, slotId: report.redcliffeSlotId ?? 0, duplicate: true };
    }

    const fail = async (reason: string, retryable: boolean): Promise<BookCollectionOutcome> => {
        await prisma.bloodReport
            .update({ where: { id: bloodReportId }, data: { redcliffeError: reason.slice(0, 500) } })
            .catch(() => undefined);
        return { ok: false, reason, retryable };
    };

    const phone = toIndianMobile(report.user.phoneNumber || report.user.whatsappNumber);
    if (!phone) return fail('No usable Indian mobile number on the account', false);

    const pincode = (report.collectionPincode ?? '').trim();
    if (!/^\d{6}$/.test(pincode)) return fail('No 6-digit pincode on the collection address', false);

    const collectionDate = report.requestedDate?.trim();
    if (!collectionDate || !/^\d{4}-\d{2}-\d{2}$/.test(collectionDate)) {
        return fail('No collection date on the booking', false);
    }

    try {
        const resolved = await resolveCoordinates({
            city: report.collectionCity,
            state: report.collectionState,
            pincode,
            area: report.collectionMainAddress ?? report.collectionAddress,
        });
        if (!resolved) return fail('Redcliffe could not place this address on their map', false);

        if (!(await isLocationServiceable(resolved.coords))) {
            return fail('Redcliffe does not collect from this area', false);
        }

        const slots = await listSlots(collectionDate, resolved.coords);
        const slot = pickSlot(slots, report.requestedTime ?? '');
        if (!slot) return fail(`No Redcliffe slot open on ${collectionDate}`, true);

        const created = await createBooking({
            // Their create call requires today's date here, not the collection date.
            bookingDate: getIstClock().dateKey,
            collectionDate,
            collectionSlot: slot.id,
            packageCodes: codes,
            customerName: sanitiseCustomerName(report.user.name),
            customerPhone: phone,
            customerWhatsapp: toIndianMobile(report.user.whatsappNumber) ?? phone,
            customerEmail: report.user.email || 'care@uveraa.com',
            customerAge: normaliseAge(report.user.age),
            customerGender: report.user.gender?.toLowerCase() === 'female' ? 'Female' : 'Male',
            customerAddress: (report.collectionAddress ?? '').slice(0, 250) || 'Address on file',
            customerLandmark: (report.collectionMainAddress ?? resolved.place.placeName).slice(0, 120),
            pincode,
            latitude: resolved.coords.latitude,
            longitude: resolved.coords.longitude,
            // We take payment at checkout, so Redcliffe bills us rather than the customer.
            isCredit: true,
            // Our own id, so their webhooks can be matched back without depending on theirs.
            referenceData: report.id,
        });

        // The hold is not a booking. Everything above is wasted if this does not happen.
        const confirmed = created.duplicate
            ? { ok: true, expired: false, message: 'already confirmed' }
            : await confirmBooking(created.bookingId, true);

        if (!confirmed.ok) {
            await prisma.bloodReport.update({
                where: { id: bloodReportId },
                data: {
                    redcliffeBookingId: created.bookingId,
                    redcliffeSlotId: slot.id,
                    redcliffeError: confirmed.expired
                        ? 'The 30-minute hold expired before it was confirmed'
                        : `Confirmation failed: ${confirmed.message ?? 'unknown'}`,
                },
            });
            return { ok: false, reason: confirmed.message ?? 'Confirmation failed', retryable: true };
        }

        await prisma.bloodReport.update({
            where: { id: bloodReportId },
            data: {
                redcliffeBookingId: created.bookingId,
                redcliffeSlotId: slot.id,
                redcliffeStatus: 'confirmed',
                redcliffeError: null,
            },
        });
        return { ok: true, bookingId: created.bookingId, slotId: slot.id, duplicate: created.duplicate };
    } catch (err) {
        logAppError('redcliffe.book_collection', err, { bloodReportId });
        if (err instanceof RedcliffeApiError) {
            return fail(err.message, err.status >= 500);
        }
        return fail(err instanceof Error ? err.message : 'Redcliffe booking failed', true);
    }
}

/** They validate age, and a missing one would fail the booking outright. */
function normaliseAge(age: number | null): number {
    if (typeof age === 'number' && age >= 1 && age <= 120) return Math.round(age);
    return 30;
}

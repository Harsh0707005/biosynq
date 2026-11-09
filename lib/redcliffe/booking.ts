/**
 * Creating and reading home-collection bookings.
 *
 * The thing to understand before changing anything here: Redcliffe refuses a second booking for
 * the same phone number on the same day. That makes an ordinary retry dangerous — a request
 * that times out on our side may well have created a booking on theirs, and retrying it comes
 * back as "Can't create more bookings today" for a booking we actually own.
 *
 * Their answer, from the integration call: the duplicate refusal carries the existing booking
 * id. So a retry that is refused for duplication is not a failure, it is the id we were missing.
 * `createBooking` treats it that way and reports `duplicate: true` rather than throwing, which
 * is what makes the call safe to repeat. They noted this id is returned on production; on
 * staging the refusal may arrive without one, in which case the booking has to be found by
 * reference instead — hence `findBookingByReference`.
 */

import {
    RedcliffeApiError,
    messageFrom,
    redcliffeRequest,
} from '@/lib/redcliffe/client';

export interface RedcliffeBookingInput {
    /** The day the booking is made — their docs require today's date, not the collection date. */
    bookingDate: string;
    /** YYYY-MM-DD, the day the sample is collected. */
    collectionDate: string;
    /** Slot id from the time-slot API. */
    collectionSlot: number;
    /** Redcliffe package codes to book. */
    packageCodes: string[];
    customerName: string;
    /** Ten digits, 6000000000–9999999999. */
    customerPhone: string;
    customerWhatsapp?: string;
    customerEmail: string;
    customerAge: number;
    customerGender: 'Male' | 'Female';
    customerAddress: string;
    customerLandmark: string;
    addressLine2?: string;
    pincode: string;
    latitude: number;
    longitude: number;
    /**
     * True when we have already taken the money and Redcliffe bills us. False makes it a
     * cash-on-collection booking, where their phlebotomist collects from the customer.
     */
    isCredit: boolean;
    /** Our own id for the booking, so their webhooks can be matched back to a BloodReport. */
    referenceData?: string;
    centerDiscount?: number;
}

export interface RedcliffeBookingResult {
    bookingId: number;
    /** True when this id came from a duplicate refusal rather than a fresh booking. */
    duplicate: boolean;
    /**
     * Whether the booking is only a thirty-minute hold. Redcliffe's create call answers
     * "Booking have been created temporary", and it lapses unless `confirmBooking` commits it.
     */
    temporary: boolean;
    raw: unknown;
}

/** Name must be alphabetical only, 3–30 characters, or they refuse the booking. */
export function sanitiseCustomerName(name: string | null | undefined): string {
    const letters = (name ?? '').replace(/[^A-Za-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (letters.length >= 3) return letters.slice(0, 30);
    // Short or non-Latin names would be refused; a neutral placeholder books successfully and
    // the real name is on our side anyway.
    return 'Uveraa Patient';
}

/** Last ten digits, which is the form they accept. Null when it cannot be one. */
export function toIndianMobile(phone: string | null | undefined): string | null {
    const digits = (phone ?? '').replace(/\D+/g, '');
    const ten = digits.slice(-10);
    if (ten.length !== 10) return null;
    if (!/^[6-9]/.test(ten)) return null;
    return ten;
}

function buildBody(input: RedcliffeBookingInput): Record<string, unknown> {
    return {
        booking_date: input.bookingDate,
        collection_date: input.collectionDate,
        collection_slot: input.collectionSlot,
        package_code: input.packageCodes,
        customer_name: input.customerName,
        customer_phonenumber: input.customerPhone,
        customer_whatsappnumber: input.customerWhatsapp || input.customerPhone,
        customer_email: input.customerEmail,
        customer_age: input.customerAge,
        customer_gender: input.customerGender,
        customer_address: input.customerAddress,
        customer_landmark: input.customerLandmark,
        customer_latitude: input.latitude,
        customer_longitude: input.longitude,
        pincode: input.pincode,
        is_credit: input.isCredit,
        booking_type: 'Homedx',
        ...(input.addressLine2 ? { address_line2: input.addressLine2 } : {}),
        ...(input.referenceData ? { reference_data: input.referenceData } : {}),
        ...(typeof input.centerDiscount === 'number' ? { center_discount: input.centerDiscount } : {}),
    };
}

/** Exposed so a booking can be previewed before it is sent, the way ops previews a courier booking. */
export function buildBookingRequest(input: RedcliffeBookingInput): Record<string, unknown> {
    return buildBody(input);
}

/**
 * Digs a booking id out of whatever shape the response has.
 *
 * On success it is a plain field. On a duplicate refusal it may be a field or embedded in the
 * message text, so the message is scanned as a last resort rather than losing the id.
 */
export function extractBookingId(body: unknown): number | null {
    const b = body as Record<string, unknown> | null;
    if (!b) return null;

    const direct = b.booking_id ?? b.bookingId ?? b.id;
    if (typeof direct === 'number' && Number.isFinite(direct)) return direct;
    if (typeof direct === 'string' && /^\d+$/.test(direct.trim())) return parseInt(direct, 10);

    const data = b.data;
    if (data && typeof data === 'object') {
        const nested = extractBookingId(Array.isArray(data) ? data[0] : data);
        if (nested) return nested;
    }

    const message = messageFrom(b);
    if (message) {
        const found = message.match(/\b(\d{6,})\b/);
        if (found) return parseInt(found[1]!, 10);
    }
    return null;
}

/** Their create call says so in the message rather than in a field. */
function isTemporary(body: unknown): boolean {
    return /temporar/i.test(messageFrom(body) ?? '');
}

/** True when the refusal is "this number already has a booking today" rather than a real error. */
export function isDuplicateBookingError(err: unknown): boolean {
    if (!(err instanceof RedcliffeApiError)) return false;
    const text = `${err.message} ${JSON.stringify(err.body ?? '')}`.toLowerCase();
    return (
        text.includes("can't create more bookings") ||
        text.includes('cant create more bookings') ||
        text.includes('cannot create more bookings') ||
        text.includes('already booking') ||
        text.includes('booking already') ||
        text.includes('already exists with this number')
    );
}

/**
 * Creates the booking, or recovers the id of the one that already exists.
 *
 * Throws only when the refusal is something we can act on — an unserviceable address, a past
 * date, a package the customer's age rules out. Those are worth surfacing to a person; a
 * duplicate is not.
 */
export async function createBooking(
    input: RedcliffeBookingInput,
): Promise<RedcliffeBookingResult> {
    try {
        const body = await redcliffeRequest<Record<string, unknown>>({
            path: '/api/external/v2/center-create-booking/',
            method: 'POST',
            body: buildBody(input),
            sideEffect: true,
            action: 'Redcliffe home collection booking',
            timeoutMs: 30000,
        });
        const bookingId = extractBookingId(body);
        if (!bookingId) {
            throw new RedcliffeApiError(
                '/api/external/v2/center-create-booking/',
                200,
                body,
                'Redcliffe accepted the booking but did not return a booking id',
            );
        }
        return { bookingId, duplicate: false, temporary: isTemporary(body), raw: body };
    } catch (err) {
        if (isDuplicateBookingError(err)) {
            const existing = extractBookingId((err as RedcliffeApiError).body);
            if (existing) {
                return { bookingId: existing, duplicate: true, temporary: false, raw: (err as RedcliffeApiError).body };
            }
            // Refused as a duplicate but without an id — only recoverable by looking it up.
            if (input.referenceData) {
                const found = await findBookingByReference(input.referenceData).catch(() => null);
                if (found?.bookingId) {
                    return { bookingId: found.bookingId, duplicate: true, temporary: false, raw: found.raw };
                }
            }
        }
        throw err;
    }
}

/**
 * Commits a temporary booking, or releases it.
 *
 * `createBooking` does not produce a booking anyone will turn up for: it reserves the slot for
 * thirty minutes and answers "Booking have been created temporary". Without this call the hold
 * lapses and the booking is cancelled, which is the single easiest way to end up telling a
 * customer their collection is booked when it is not.
 *
 * `confirmed: false` hands the slot back deliberately — the right thing to do when our own
 * side failed after the hold was taken.
 */
export async function confirmBooking(
    bookingId: number,
    confirmed: boolean = true,
): Promise<{ ok: boolean; expired: boolean; message?: string; raw: unknown }> {
    try {
        const body = await redcliffeRequest<Record<string, unknown>>({
            path: '/api/external/v2/center-confirm-booking/',
            method: 'POST',
            body: { booking_id: String(bookingId), is_confirmed: String(confirmed) },
            sideEffect: true,
            action: 'Redcliffe booking confirmation',
        });
        return { ok: true, expired: false, message: messageFrom(body), raw: body };
    } catch (err) {
        if (err instanceof RedcliffeApiError) {
            const text = `${err.message} ${JSON.stringify(err.body ?? '')}`.toLowerCase();
            // The thirty minutes ran out. The slot is gone and the booking has to start again;
            // a caller that treats this as a generic failure would leave the customer waiting
            // on a booking that no longer exists.
            const expired = text.includes('expired');
            return { ok: false, expired, message: err.message, raw: err.body };
        }
        throw err;
    }
}

export interface RedcliffeBookingSummary {
    bookingId: number;
    /** Their own words, e.g. "phlebo assigned", "pending". Kept verbatim; we do not map it. */
    status: string | null;
    collectionDate: string | null;
    /** Slot id. Their response nests it in an object, unlike the integer create-booking takes. */
    collectionSlot: number | null;
    collectionSlotLabel: string | null;
    /** The reference we sent on create. */
    referenceData: string | null;
    customerName: string | null;
    raw: unknown;
}

function toSummary(row: Record<string, unknown>): RedcliffeBookingSummary {
    const slot = row.collection_slot;
    const slotObj = slot && typeof slot === 'object' ? (slot as Record<string, unknown>) : null;
    const status = row.booking_status;
    return {
        bookingId: extractBookingId(row) ?? 0,
        // Documented as { id, value }; actually a plain string. Both are handled rather than
        // trusting either, because the doc and the live API disagree here.
        status:
            typeof status === 'string'
                ? status
                : status && typeof status === 'object'
                  ? ((status as { value?: unknown }).value as string) ?? null
                  : null,
        collectionDate: typeof row.collection_date === 'string' ? row.collection_date : null,
        collectionSlot:
            typeof slot === 'number'
                ? slot
                : typeof slotObj?.id === 'number'
                  ? (slotObj.id as number)
                  : null,
        collectionSlotLabel: typeof slotObj?.slot === 'string' ? (slotObj.slot as string) : null,
        // `reference_data` is what carries our id. `client_refid` is documented for it and is
        // always null in practice.
        referenceData:
            (typeof row.reference_data === 'string' && row.reference_data) ||
            (typeof row.client_refid === 'string' && row.client_refid) ||
            null,
        customerName: typeof row.customer_name === 'string' ? row.customer_name : null,
        raw: row,
    };
}

/**
 * Their booking list.
 *
 * Two things the documentation gets wrong, both found by running it: the path needs its
 * trailing slash or it 301s to a response with no body, and the payload is a bare array rather
 * than `{ status, data }`.
 */
async function queryBookings(
    query: Record<string, string | number>,
): Promise<RedcliffeBookingSummary[]> {
    const body = await redcliffeRequest<unknown>({
        path: '/api/external/v2/center-get-booking/',
        query,
    });
    const rows = Array.isArray(body)
        ? (body as Record<string, unknown>[])
        : Array.isArray((body as { data?: unknown })?.data)
          ? ((body as { data: Record<string, unknown>[] }).data)
          : [];
    return rows.map(toSummary);
}

/** Current state of a booking. Their status is the authority, not anything we cached. */
export async function getBooking(bookingId: number): Promise<RedcliffeBookingSummary | null> {
    const rows = await queryBookings({ booking_id: bookingId });
    return rows.find((r) => r.bookingId === bookingId) ?? null;
}

/**
 * Finds a booking by the reference we sent with it — the recovery path when a create failed in
 * a way that may still have created something.
 *
 * The filter must be `reference_data`. The documented `client_ref_id` is not a filter they
 * recognise, and an unrecognised filter is ignored rather than rejected: it answers with every
 * booking on the account. Matching is re-checked here so that, if they ever change which
 * parameters they honour, this returns nothing rather than somebody else's booking.
 */
export async function findBookingByReference(
    referenceData: string,
): Promise<RedcliffeBookingSummary | null> {
    const rows = await queryBookings({ reference_data: referenceData });
    return rows.find((r) => r.referenceData === referenceData) ?? null;
}

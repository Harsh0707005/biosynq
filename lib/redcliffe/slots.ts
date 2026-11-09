/**
 * Collection slots.
 *
 * Redcliffe books against a slot id, not a time string. Our own booking screen offers times we
 * chose ourselves, so the id has to be looked up for the date and the exact place — slot
 * availability is per area, and the same 9am slot can be open in one locality and full in the
 * next.
 */

import { redcliffeRequest } from '@/lib/redcliffe/client';
import type { RedcliffeCoordinates } from '@/lib/redcliffe/location';

export interface RedcliffeSlot {
    id: number;
    /** How many collections they can still take in this window. Zero means full. */
    availableSlot: number;
    /** 24-hour "HH:MM:SS". */
    startTime: string;
    endTime: string;
    /** "09:00 AM". */
    startTime12: string;
    endTime12: string;
}

interface RawSlot {
    id?: number;
    available_slot?: number;
    format_24_hrs?: { start_time?: string; end_time?: string };
    format_12_hrs?: { start_time?: string; end_time?: string };
}

/**
 * Open slots for a date at a point, in the order Redcliffe returns them — which is not
 * chronological, so anything showing these to a person should sort them.
 *
 * `collectionDate` is YYYY-MM-DD in IST, the day the sample is collected.
 */
export async function listSlots(
    collectionDate: string,
    coords: RedcliffeCoordinates,
): Promise<RedcliffeSlot[]> {
    const body = await redcliffeRequest<{ results?: RawSlot[] }>({
        path: '/api/booking/v2/get-time-slot-list/',
        query: {
            collection_date: collectionDate,
            latitude: coords.latitude,
            longitude: coords.longitude,
        },
    });
    const rows = Array.isArray(body?.results) ? body.results : [];
    return rows
        .filter((r): r is RawSlot & { id: number } => typeof r.id === 'number')
        .map((r) => ({
            id: r.id,
            availableSlot: typeof r.available_slot === 'number' ? r.available_slot : 0,
            startTime: r.format_24_hrs?.start_time ?? '',
            endTime: r.format_24_hrs?.end_time ?? '',
            startTime12: r.format_12_hrs?.start_time ?? '',
            endTime12: r.format_12_hrs?.end_time ?? '',
        }))
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
}

/**
 * The open slot that best matches a wanted time.
 *
 * Our screen offers its own times, so an exact match is not guaranteed — the nearest open slot
 * that starts no earlier than the one they picked is the honest substitute, falling back to the
 * closest earlier one rather than failing the booking outright. Returns null only when the day
 * has nothing open at all.
 */
export function pickSlot(slots: RedcliffeSlot[], wantedStart: string): RedcliffeSlot | null {
    const open = slots.filter((s) => s.availableSlot > 0);
    if (open.length === 0) return null;

    const want = normaliseTime(wantedStart);
    if (!want) return open[0]!;

    const exact = open.find((s) => s.startTime === want);
    if (exact) return exact;

    const laterSame = open.filter((s) => s.startTime >= want);
    if (laterSame.length > 0) return laterSame[0]!;

    return open[open.length - 1]!;
}

/** "9:00 AM", "09:00", "09:00:00" → "09:00:00". Null when it is not a time at all. */
export function normaliseTime(input: string | null | undefined): string | null {
    const raw = (input ?? '').trim();
    if (!raw) return null;

    const ampm = raw.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
    if (ampm) {
        let hour = parseInt(ampm[1]!, 10);
        const minute = ampm[2] ?? '00';
        const suffix = ampm[3]!.toLowerCase();
        if (suffix === 'pm' && hour !== 12) hour += 12;
        if (suffix === 'am' && hour === 12) hour = 0;
        return `${String(hour).padStart(2, '0')}:${minute}:00`;
    }

    const hhmm = raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (hhmm) {
        return `${hhmm[1]!.padStart(2, '0')}:${hhmm[2]}:${hhmm[3] ?? '00'}`;
    }
    return null;
}

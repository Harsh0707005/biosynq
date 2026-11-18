import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { isRedcliffeConfigured } from '@/lib/redcliffe/client';
import { resolveCoordinates, isLocationServiceable } from '@/lib/redcliffe/location';
import { listSlots } from '@/lib/redcliffe/slots';

/**
 * What Redcliffe will actually accept for an address and a date, before anything is booked.
 *
 * Read-only on their side, so this runs on the dev environment too — it is the booking itself
 * that DEV_SAFE_MODE blocks, not the lookups. Slot availability is per area: the same 9am
 * window can be open in one locality and full in the next, which is why this takes the whole
 * address rather than a pincode alone.
 */
export async function GET(req: NextRequest) {
    if (!(await getAdminSession())) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!isRedcliffeConfigured()) {
        return NextResponse.json(
            { error: 'Redcliffe is not configured on this environment (REDCLIFFE_API_KEY / REDCLIFFE_API_HOST).' },
            { status: 503 },
        );
    }

    const p = req.nextUrl.searchParams;
    const date = (p.get('date') ?? '').trim();
    const pincode = (p.get('pincode') ?? '').trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return NextResponse.json({ error: 'A collection date (YYYY-MM-DD) is needed.' }, { status: 400 });
    }
    if (!/^\d{6}$/.test(pincode)) {
        return NextResponse.json({ error: 'A 6-digit pincode is needed.' }, { status: 400 });
    }

    try {
        const resolved = await resolveCoordinates({
            city: p.get('city'),
            state: p.get('state'),
            pincode,
            area: p.get('area'),
        });
        if (!resolved) {
            return NextResponse.json({
                serviceable: false,
                reason: 'Redcliffe could not place this address on their map.',
                place: null,
                slots: [],
            });
        }

        if (!(await isLocationServiceable(resolved.coords))) {
            return NextResponse.json({
                serviceable: false,
                reason: 'Redcliffe does not collect from this area.',
                place: resolved.place,
                slots: [],
            });
        }

        const slots = await listSlots(date, resolved.coords);
        return NextResponse.json({
            serviceable: true,
            reason: null,
            place: resolved.place,
            slots: slots.map((s) => ({
                id: s.id,
                label: `${s.startTime12} – ${s.endTime12}`,
                startTime: s.startTime,
                availableSlot: s.availableSlot,
            })),
        });
    } catch (err) {
        console.error('[admin/redcliffe/slots]', err);
        return NextResponse.json(
            { error: err instanceof Error ? err.message : 'Could not reach Redcliffe.' },
            { status: 502 },
        );
    }
}

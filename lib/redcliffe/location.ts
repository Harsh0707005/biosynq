/**
 * Turning an address into something Redcliffe can collect from.
 *
 * Create-booking wants `customer_latitude` and `customer_longitude` to six decimal places, and
 * we only ever ask customers for an address and a pincode. Redcliffe's own place lookup closes
 * that gap: a text query returns their internal place ids ("eloc"), and an eloc resolves to
 * coordinates. Going through their lookup rather than a general geocoder matters, because the
 * coordinates then come from the same map their serviceability and slot APIs are keyed on.
 */

import { redcliffeRequest } from '@/lib/redcliffe/client';

export interface RedcliffePlace {
    /** LOCALITY, SUB_LOCALITY, SUBSUBLOCALITY, … */
    type: string;
    eloc: string;
    placeName: string;
    placeAddress: string;
}

export interface RedcliffeCoordinates {
    latitude: number;
    longitude: number;
}

/**
 * Places matching a free-text area query, best match first.
 *
 * Their matching is on area names, not full street addresses: "Koramangala" resolves, a house
 * number and street does not. Callers should search the locality or the pincode.
 */
export async function searchPlaces(query: string): Promise<RedcliffePlace[]> {
    const body = await redcliffeRequest<{ data?: RedcliffePlace[] }>({
        path: '/api/partner/v2/get-partner-location-2-eloc/',
        query: { place_query: query },
    });
    return Array.isArray(body?.data) ? body.data : [];
}

export async function coordinatesForEloc(eloc: string): Promise<RedcliffeCoordinates | null> {
    const body = await redcliffeRequest<{ latitude?: number; longitude?: number }>({
        path: '/api/partner/v2/get-partner-loc-2-eloc/',
        query: { eloc },
    });
    const { latitude, longitude } = body ?? {};
    if (typeof latitude !== 'number' || typeof longitude !== 'number') return null;
    return { latitude, longitude };
}

/**
 * Whether a phlebotomist can reach a point. Worth checking before taking money for a
 * collection: an unserviceable area fails at create-booking, and by then the customer has paid.
 */
export async function isLocationServiceable(coords: RedcliffeCoordinates): Promise<boolean> {
    try {
        const body = await redcliffeRequest<{ status?: string }>({
            path: '/api/center/v2/is-location-serviceable/',
            query: { latitude: coords.latitude, longitude: coords.longitude },
        });
        return (body?.status ?? '').toLowerCase() === 'success';
    } catch {
        // They answer a non-serviceable area with a refusal rather than a false, and an
        // unreachable API is not a statement about the address either way.
        return false;
    }
}

/**
 * Best-effort coordinates for an address we hold, trying the most specific thing first.
 *
 * Pincode alone is the most reliable query — it is the one field we validate on the way in —
 * but a locality name usually lands closer to the actual doorstep, so it is tried first.
 */
export async function resolveCoordinates(input: {
    city?: string | null;
    state?: string | null;
    pincode?: string | null;
    /** Street address. Only its tail end is any use to their lookup. */
    area?: string | null;
}): Promise<{ coords: RedcliffeCoordinates; place: RedcliffePlace } | null> {
    const queries = [
        input.area && input.city ? `${input.area}, ${input.city}` : null,
        input.city && input.state ? `${input.city}, ${input.state}` : null,
        input.city,
        input.pincode,
    ].filter((q): q is string => Boolean(q && q.trim()));

    for (const query of queries) {
        let places: RedcliffePlace[] = [];
        try {
            places = await searchPlaces(query);
        } catch {
            continue;
        }
        for (const place of places) {
            // A pincode we already hold should win over a same-named locality elsewhere.
            if (input.pincode && !place.placeAddress.includes(input.pincode) && places.length > 1) {
                const better = places.find((p) => p.placeAddress.includes(input.pincode!));
                if (better && better !== place) continue;
            }
            try {
                const coords = await coordinatesForEloc(place.eloc);
                if (coords) return { coords, place };
            } catch {
                // Try the next candidate.
            }
        }
    }
    return null;
}

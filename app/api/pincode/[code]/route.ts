import { NextRequest, NextResponse } from 'next/server';

/**
 * Pincode -> city/state lookup for the blood-test booking address form. Uses India Post's
 * public pincode API (no key, no maps integration) — just a postal lookup, not geocoding.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
    const { code } = await params;
    const pincode = code?.trim() ?? '';

    if (!/^\d{6}$/.test(pincode)) {
        return NextResponse.json({ error: 'Enter a valid 6-digit pincode' }, { status: 400 });
    }

    try {
        const res = await fetch(`https://api.postalpincode.in/pincode/${pincode}`, { cache: 'no-store' });
        const data = await res.json().catch(() => null);
        const postOffice = Array.isArray(data) ? data[0]?.PostOffice?.[0] : null;

        if (!postOffice?.District || !postOffice?.State) {
            return NextResponse.json({ error: 'Pincode not found' }, { status: 404 });
        }

        return NextResponse.json({ city: postOffice.District as string, state: postOffice.State as string });
    } catch {
        return NextResponse.json({ error: 'Pincode lookup failed' }, { status: 502 });
    }
}

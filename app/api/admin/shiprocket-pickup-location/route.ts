import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import {
    listShiprocketPickupLocations,
    ShiprocketConfigError,
    ShiprocketBookingError,
    type ShiprocketPickupLocation,
} from '@/lib/shipping/shiprocket';

/**
 * Pickup locations are created in the Shiprocket dashboard, not here. This only records which
 * of them we collect from, and its pincode, which is also what rate lookups quote from.
 */
export async function GET() {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const settings = await prisma.shiprocketPickupSettings.findUnique({ where: { id: 'singleton' } });

    let locations: ShiprocketPickupLocation[] = [];
    let listError: string | null = null;
    try {
        locations = await listShiprocketPickupLocations();
    } catch (err) {
        // A listing failure must not hide the saved setting, so it is reported alongside it.
        listError =
            err instanceof ShiprocketConfigError || err instanceof ShiprocketBookingError || err instanceof Error
                ? err.message
                : 'Could not list Shiprocket pickup locations';
    }

    return NextResponse.json({ settings, locations, listError });
}

export async function PUT(req: NextRequest) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const pickupLocationName =
        typeof body.pickupLocationName === 'string' ? body.pickupLocationName.trim() : '';
    const pickupLocationId = typeof body.pickupLocationId === 'string' ? body.pickupLocationId.trim() : null;
    const pincode = typeof body.pincode === 'string' ? body.pincode.trim() : null;
    const city = typeof body.city === 'string' ? body.city.trim() : null;
    const state = typeof body.state === 'string' ? body.state.trim() : null;

    if (!pickupLocationName) {
        return NextResponse.json({ error: 'pickupLocationName is required.' }, { status: 400 });
    }
    if (pincode && !/^\d{6}$/.test(pincode)) {
        return NextResponse.json({ error: 'Pickup pincode must be 6 digits.' }, { status: 400 });
    }

    const data = {
        pickupLocationName,
        pickupLocationId,
        pincode,
        city,
        state,
        selectedAt: new Date(),
        lastError: null,
    };

    const settings = await prisma.shiprocketPickupSettings.upsert({
        where: { id: 'singleton' },
        create: { id: 'singleton', ...data },
        update: data,
    });

    return NextResponse.json({ success: true, settings });
}

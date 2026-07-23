import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import {
    createRapidShypPickupLocation,
    pickupLocationErrorFromResponse,
    RapidShypConfigError,
    RapidShypBookingError,
} from '@/lib/shipping/rapidshyp';

export async function GET() {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const settings = await prisma.rapidShypPickupSettings.findUnique({ where: { id: 'singleton' } });
    return NextResponse.json({ settings });
}

export async function PUT(req: NextRequest) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { addressName, contactName, contactPhone, email, addressLine1, addressLine2, pincode, gstin } = body;

    if (!addressName?.trim() || !contactName?.trim() || !contactPhone?.trim() || !email?.trim() || !addressLine1?.trim() || !pincode?.trim()) {
        return NextResponse.json(
            { error: 'Location label, contact name, contact phone, email, address line 1, and pincode are required.' },
            { status: 400 },
        );
    }

    const draft = {
        addressName: addressName.trim(),
        contactName: contactName.trim(),
        contactPhone: contactPhone.trim(),
        email: email.trim(),
        addressLine1: addressLine1.trim(),
        addressLine2: addressLine2?.trim() || null,
        pincode: pincode.trim(),
        gstin: gstin?.trim() || null,
    };

    try {
        const result = await createRapidShypPickupLocation({
            addressName: draft.addressName,
            contactName: draft.contactName,
            contactPhone: draft.contactPhone,
            email: draft.email,
            addressLine1: draft.addressLine1,
            addressLine2: draft.addressLine2 ?? undefined,
            pincode: draft.pincode,
            gstin: draft.gstin ?? undefined,
        });

        if (!result.success) {
            const error = pickupLocationErrorFromResponse(result);
            console.error('[rapidshyp] pickup location rejected:', result.httpStatus, JSON.stringify(result.raw));
            const settings = await prisma.rapidShypPickupSettings.upsert({
                where: { id: 'singleton' },
                create: { id: 'singleton', ...draft, lastError: error },
                update: { ...draft, lastError: error },
            });
            return NextResponse.json({ error, settings }, { status: 502 });
        }

        const pickupLocationName = (result.raw.pickup_location_name as string) ?? draft.addressName;
        const settings = await prisma.rapidShypPickupSettings.upsert({
            where: { id: 'singleton' },
            create: { id: 'singleton', ...draft, pickupLocationName, registeredAt: new Date(), lastError: null },
            update: { ...draft, pickupLocationName, registeredAt: new Date(), lastError: null },
        });
        return NextResponse.json({ success: true, settings });
    } catch (err) {
        const message =
            err instanceof RapidShypConfigError || err instanceof RapidShypBookingError || err instanceof Error
                ? err.message
                : 'Could not register pickup location';
        const settings = await prisma.rapidShypPickupSettings.upsert({
            where: { id: 'singleton' },
            create: { id: 'singleton', ...draft, lastError: message },
            update: { ...draft, lastError: message },
        });
        return NextResponse.json({ error: message, settings }, { status: 502 });
    }
}

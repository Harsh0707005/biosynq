import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { triggerRapidShypBooking } from '@/lib/ops/rapidshypBooking';

function isPositiveNumber(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

function optionalCourierCode(v: unknown): string | null {
    if (typeof v !== 'string') return null;
    const trimmed = v.trim();
    return trimmed || null;
}

/** Books (or re-books) a RapidShyp courier for an order, using the package weight/dimensions the admin entered in the confirmation modal. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const { packageWeight, packageLength, packageBreadth, packageHeight, courierCode } = body;

    if (
        !isPositiveNumber(packageWeight) ||
        !isPositiveNumber(packageLength) ||
        !isPositiveNumber(packageBreadth) ||
        !isPositiveNumber(packageHeight)
    ) {
        return NextResponse.json(
            { error: 'Package weight and dimensions are required and must be greater than 0.' },
            { status: 400 },
        );
    }

    const result = await triggerRapidShypBooking(
        id,
        { packageWeight, packageLength, packageBreadth, packageHeight },
        { courierCode: optionalCourierCode(courierCode) },
    );

    if (!result.success) {
        return NextResponse.json({ error: result.error, order: result.order }, { status: 502 });
    }
    return NextResponse.json({ success: true, order: result.order });
}

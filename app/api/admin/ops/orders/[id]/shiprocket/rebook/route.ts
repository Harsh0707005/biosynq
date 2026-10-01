import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { triggerShiprocketRebook } from '@/lib/ops/shiprocketBooking';
import { ShiprocketConfigError } from '@/lib/shipping/shiprocket';

function isPositiveNumber(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

function optionalCourierId(v: unknown): string | null {
    if (typeof v !== 'string') return null;
    const trimmed = v.trim();
    return trimmed || null;
}

/** Books a fresh Shiprocket shipment for an order that already has one, under a new order id. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const { packageWeight, packageLength, packageBreadth, packageHeight, courierId } = body;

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

    try {
        const result = await triggerShiprocketRebook(
            id,
            { packageWeight, packageLength, packageBreadth, packageHeight },
            { courierId: optionalCourierId(courierId) },
        );

        if (!result.success) {
            // A missing credential is a configuration problem, not a bad request.
            const status = result.error?.includes('SHIPROCKET_') ? 503 : 502;
            return NextResponse.json({ error: result.error, order: result.order }, { status });
        }
        return NextResponse.json({ success: true, order: result.order });
    } catch (err) {
        const status = err instanceof ShiprocketConfigError ? 503 : 500;
        const message = err instanceof Error ? err.message : 'Shiprocket rebook failed';
        return NextResponse.json({ error: message }, { status });
    }
}

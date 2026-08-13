import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { triggerRapidShypRebook } from '@/lib/ops/rapidshypBooking';
import { RapidShypConfigError } from '@/lib/shipping/rapidshyp';

function isPositiveNumber(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

function optionalCourierCode(v: unknown): string | null {
    if (typeof v !== 'string') return null;
    const trimmed = v.trim();
    return trimmed || null;
}

/**
 * Rebooks a RapidShyp courier for an order that already has a prior booking attempt
 * (including when the original RapidShyp shipment was cancelled). Uses a unique seller
 * orderId so RapidShyp accepts the new booking.
 */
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

    try {
        const result = await triggerRapidShypRebook(
            id,
            {
                packageWeight,
                packageLength,
                packageBreadth,
                packageHeight,
            },
            { courierCode: optionalCourierCode(courierCode) },
        );

        if (!result.success) {
            const status = result.error?.includes('RAPIDSHYP_API_KEY') ? 503 : 502;
            return NextResponse.json({ error: result.error, order: result.order }, { status });
        }
        return NextResponse.json({ success: true, order: result.order });
    } catch (err) {
        if (err instanceof RapidShypConfigError) {
            return NextResponse.json(
                { error: err.message || 'RapidShyp credentials/config are missing.' },
                { status: 503 },
            );
        }
        const message = err instanceof Error ? err.message : 'RapidShyp rebook failed';
        return NextResponse.json({ error: message }, { status: 502 });
    }
}

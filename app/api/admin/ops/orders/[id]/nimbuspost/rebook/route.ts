import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { triggerNimbusPostRebook } from '@/lib/ops/nimbuspostBooking';
import { NimbusPostConfigError } from '@/lib/shipping/nimbuspost';

function isPositiveNumber(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

function optionalCourierId(v: unknown): string | null {
    if (typeof v !== 'string') return null;
    const trimmed = v.trim();
    return trimmed || null;
}

/**
 * Rebooks a NimbusPost courier for an order that already has a prior booking attempt.
 * Uses a unique order_number suffix so NimbusPost accepts the new booking.
 */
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
        const result = await triggerNimbusPostRebook(
            id,
            {
                packageWeight,
                packageLength,
                packageBreadth,
                packageHeight,
            },
            { courierId: optionalCourierId(courierId) },
        );

        if (!result.success) {
            const status = result.error?.includes('NIMBUSPOST_API') ? 503 : 502;
            return NextResponse.json({ error: result.error, order: result.order }, { status });
        }
        return NextResponse.json({ success: true, order: result.order });
    } catch (err) {
        if (err instanceof NimbusPostConfigError) {
            return NextResponse.json(
                { error: err.message || 'NimbusPost credentials/config are missing.' },
                { status: 503 },
            );
        }
        const message = err instanceof Error ? err.message : 'NimbusPost rebook failed';
        return NextResponse.json({ error: message }, { status: 502 });
    }
}

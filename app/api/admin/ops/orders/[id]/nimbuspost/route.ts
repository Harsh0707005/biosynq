import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { triggerNimbusPostBooking } from '@/lib/ops/nimbuspostBooking';

function isPositiveNumber(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

function optionalCourierId(v: unknown): string | null {
    if (typeof v !== 'string') return null;
    const trimmed = v.trim();
    return trimmed || null;
}

/** Books a NimbusPost courier for an order via POST /v2/shipments (create + book). */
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

    const result = await triggerNimbusPostBooking(
        id,
        { packageWeight, packageLength, packageBreadth, packageHeight },
        { courierId: optionalCourierId(courierId) },
    );

    if (!result.success) {
        return NextResponse.json({ error: result.error, order: result.order }, { status: 502 });
    }
    return NextResponse.json({ success: true, order: result.order });
}

import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { triggerRapidShypBooking } from '@/lib/ops/rapidshypBooking';

/** Manually (re)trigger a RapidShyp courier booking for an order — e.g. after fixing an address/pincode issue. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const result = await triggerRapidShypBooking(id);

    if (!result.success) {
        return NextResponse.json({ error: result.error, order: result.order }, { status: 502 });
    }
    return NextResponse.json({ success: true, order: result.order });
}

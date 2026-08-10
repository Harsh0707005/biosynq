import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { previewNimbusPostBooking } from '@/lib/ops/nimbuspostBooking';

/** Builds (without sending) the exact NimbusPost request body — shown in the ops confirmation modal. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const rebook = req.nextUrl.searchParams.get('rebook') === '1';
    const preview = await previewNimbusPostBooking(id, { rebook });

    if (!preview.ok) {
        return NextResponse.json({ error: preview.error }, { status: 400 });
    }
    return NextResponse.json({ requestBody: preview.requestBody });
}

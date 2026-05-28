import { NextRequest, NextResponse } from 'next/server';
import { renderToStream } from '@react-pdf/renderer';
import { getAdminSession } from '@/lib/auth/adminSession';
import { getOrderOpsContext } from '@/lib/ops/getOrderOpsContext';
import { buildPickSheetData, buildSupplementSummaryRows } from '@/lib/ops/pickSheetData';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { SupplementSummaryDocument } from '@/lib/pdf/SupplementSummaryDocument';

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    await ensureSkuMasterLoaded();
    const ctx = await getOrderOpsContext(id);
    if (!ctx) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const rows = buildSupplementSummaryRows(ctx.stack.mandatory, ctx.stack.optional);
    if (rows.length === 0) {
        return NextResponse.json(
            { error: 'No supplement stack on this order. Doctor-approved IPD required.' },
            { status: 400 },
        );
    }

    const pickMeta = buildPickSheetData({
        uvOrderId: ctx.order.uvOrderId,
        customerName: ctx.user.name,
        planMonth: ctx.planMonth,
        mandatory: ctx.stack.mandatory,
        optional: ctx.stack.optional,
    });

    const stream = await renderToStream(
        <SupplementSummaryDocument
            uvOrderId={ctx.order.uvOrderId}
            customerName={ctx.user.name}
            planMonth={ctx.planMonth}
            printDate={pickMeta?.printDate ?? new Date().toLocaleDateString('en-GB')}
            rows={rows}
        />,
    );

    const safeId = ctx.order.uvOrderId.replace(/[^a-zA-Z0-9_-]/g, '_');

    return new NextResponse(stream as unknown as ReadableStream, {
        headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="UVERAA_Supplement_Summary_${safeId}.pdf"`,
        },
    });
}

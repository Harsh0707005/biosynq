import { NextRequest, NextResponse } from 'next/server';
import { renderToStream } from '@react-pdf/renderer';
import { getAdminSession } from '@/lib/auth/adminSession';
import { getOrderOpsContext } from '@/lib/ops/getOrderOpsContext';
import { buildBoxInsertData } from '@/lib/ops/boxInsertData';
import { ensureIngredientMasterLoaded } from '@/lib/ops/ingredientMasterLoader';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { BoxInsertDocument } from '@/lib/pdf/BoxInsertDocument';

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    await Promise.all([ensureSkuMasterLoaded(), ensureIngredientMasterLoaded()]);
    const ctx = await getOrderOpsContext(id);
    if (!ctx) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const data = buildBoxInsertData({
        customerName: ctx.user.name,
        orderId: ctx.order.uvOrderId,
        orderDate: ctx.order.createdAt,
        mandatory: ctx.stack.mandatory,
        optional: ctx.stack.optional,
    });

    if (!data) {
        return NextResponse.json(
            { error: 'No supplement stack on this order. Doctor-approved IPD required.' },
            { status: 400 },
        );
    }

    const stream = await renderToStream(<BoxInsertDocument data={data} />);
    const safeId = ctx.order.uvOrderId.replace(/[^a-zA-Z0-9_-]/g, '_');

    return new NextResponse(stream as unknown as ReadableStream, {
        headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="UVERAA_Box_Insert_${safeId}.pdf"`,
        },
    });
}

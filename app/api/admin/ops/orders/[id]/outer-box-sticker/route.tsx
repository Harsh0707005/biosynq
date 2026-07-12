import { NextRequest, NextResponse } from 'next/server';
import { renderToStream } from '@react-pdf/renderer';
import { getAdminSession } from '@/lib/auth/adminSession';
import { getOrderOpsContext } from '@/lib/ops/getOrderOpsContext';
import { buildOuterBoxStickerData } from '@/lib/ops/outerBoxStickerData';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { ensureUvPatientId } from '@/lib/patient/allocateUvPatientId';
import { OuterBoxStickerDocument } from '@/lib/pdf/OuterBoxStickerDocument';
import { prisma } from '@/lib/prisma/db';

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

    const order = await prisma.order.findUnique({
        where: { id },
        select: { userId: true, amount: true, originalAmount: true, discountAmount: true },
    });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const kitId = await ensureUvPatientId(order.userId);

    // MRP = what the user would have paid without any discount/promo code applied.
    const mrp = order.originalAmount ?? order.amount + (order.discountAmount ?? 0);

    const data = buildOuterBoxStickerData({
        customerName: ctx.user.name,
        planMonth: ctx.planMonth,
        kitId,
        orderDate: ctx.order.createdAt,
        mandatory: ctx.stack.mandatory,
        optional: ctx.stack.optional,
        mrp,
        mfgDate: new Date(),
    });

    if (!data) {
        return NextResponse.json(
            { error: 'No supplement stack on this order. Doctor-approved IPD required.' },
            { status: 400 },
        );
    }

    const stream = await renderToStream(<OuterBoxStickerDocument data={data} />);
    const safePatient = kitId.replace(/[^a-zA-Z0-9_-]/g, '_');

    return new NextResponse(stream as unknown as ReadableStream, {
        headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="UVERAA_OuterBox_Sticker_${safePatient}.pdf"`,
        },
    });
}

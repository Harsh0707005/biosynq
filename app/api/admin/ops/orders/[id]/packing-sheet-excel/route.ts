import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { getOrderOpsContext } from '@/lib/ops/getOrderOpsContext';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { buildPackingWorkbook } from '@/lib/ops/excelPickPackSheets';
import { ensureUvPatientId } from '@/lib/patient/allocateUvPatientId';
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

    if (!ctx.stack.mandatory.length && !ctx.stack.optional.length) {
        return NextResponse.json(
            { error: 'No supplement stack on this order. Doctor-approved IPD required.' },
            { status: 400 },
        );
    }

    const order = await prisma.order.findUnique({
        where: { id },
        select: { userId: true, dispatchedAt: true },
    });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const uvPatientId = await ensureUvPatientId(order.userId);

    const buffer = await buildPackingWorkbook({
        uvOrderId: ctx.order.uvOrderId,
        uvPatientId,
        customerName: ctx.user.name,
        planMonth: ctx.planMonth,
        dispatchDate: order.dispatchedAt ?? null,
        mandatory: ctx.stack.mandatory,
        optional: ctx.stack.optional,
    });

    const safeId = ctx.order.uvOrderId.replace(/[^a-zA-Z0-9_-]/g, '_');

    return new NextResponse(buffer as unknown as ReadableStream, {
        headers: {
            'Content-Type':
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="UVERAA_Packing_Sheet_${safeId}.xlsx"`,
        },
    });
}

import { NextRequest, NextResponse } from 'next/server';
import { renderToStream } from '@react-pdf/renderer';
import { getAdminSession } from '@/lib/auth/adminSession';
import { getOrderOpsContext } from '@/lib/ops/getOrderOpsContext';
import { buildDeliveryStickerData } from '@/lib/ops/deliveryStickerData';
import { ensureUvPatientId } from '@/lib/patient/allocateUvPatientId';
import { getLatestThyrocareAddress } from '@/lib/ops/thyrocareAddress';
import { DeliveryStickerDocument } from '@/lib/pdf/DeliveryStickerDocument';
import { prisma } from '@/lib/prisma/db';

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const ctx = await getOrderOpsContext(id);
    if (!ctx) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const order = await prisma.order.findUnique({
        where: { id },
        select: {
            userId: true,
            shippingName: true,
            shippingPhone: true,
            shippingAddress: true,
            shippingCity: true,
            shippingState: true,
            shippingPincode: true,
        },
    });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const [kitId, questionnaire, thyrocareAddress] = await Promise.all([
        ensureUvPatientId(order.userId),
        prisma.questionnaireResponse.findUnique({
            where: { userId: order.userId },
            select: { responses: true },
        }),
        getLatestThyrocareAddress(order.userId),
    ]);

    const responses = (questionnaire?.responses ?? {}) as Record<string, unknown>;
    const onboardingCity = typeof responses.city === 'string' ? responses.city.trim() : '';

    const data = buildDeliveryStickerData({
        customerName: order.shippingName || ctx.user.name,
        phoneNumber: order.shippingPhone || ctx.user.phoneNumber,
        addressLine: order.shippingAddress ?? thyrocareAddress?.mainAddress ?? null,
        city: order.shippingCity ?? (order.shippingAddress ? null : thyrocareAddress?.city ?? (onboardingCity || null)),
        state: order.shippingState ?? (order.shippingAddress ? null : thyrocareAddress?.state ?? null),
        pincode: order.shippingPincode ?? (order.shippingAddress ? null : thyrocareAddress?.pincode ?? null),
        uvOrderId: ctx.order.uvOrderId,
        planMonth: ctx.planMonth,
        orderDate: ctx.order.createdAt,
    });

    const stream = await renderToStream(<DeliveryStickerDocument data={data} />);
    const safePatient = kitId.replace(/[^a-zA-Z0-9_-]/g, '_');

    return new NextResponse(stream as unknown as ReadableStream, {
        headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="UVERAA_Delivery_Sticker_${safePatient}.pdf"`,
        },
    });
}

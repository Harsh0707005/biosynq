import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import {
    getStickerAsset,
    parseOrderStickerAssets,
} from '@/lib/ops/stickerAssets';
import { parsePaidStackSnapshot } from '@/lib/ops/paidStackSnapshot';

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const order = await prisma.order.findUnique({
        where: { id },
        select: {
            stickerAssets: true,
            paidStackSnapshot: true,
            user: { select: { uvPatientId: true } },
        },
    });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const assets = parseOrderStickerAssets(order.stickerAssets);
    const snapshot = parsePaidStackSnapshot(order.paidStackSnapshot);

    return NextResponse.json({
        uvPatientId: order.user.uvPatientId,
        kitDays: snapshot?.kitDays ?? null,
        hasPaidStack: Boolean(snapshot),
        front: getStickerAsset(assets, 'front'),
        back: getStickerAsset(assets, 'back'),
    });
}

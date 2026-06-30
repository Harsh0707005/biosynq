import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import { parseOrderStickerAssets, setStickerAsset } from '@/lib/ops/stickerAssets';
import type { Prisma } from '@prisma/client';

export async function POST(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const order = await prisma.order.findUnique({
        where: { id },
        select: { stickerAssets: true },
    });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const assets = parseOrderStickerAssets(order.stickerAssets);
    const next = setStickerAsset(assets, 'combined', {
        status: 'idle',
        error: null,
        s3Key: null,
    });

    await prisma.order.update({
        where: { id },
        data: { stickerAssets: next as unknown as Prisma.InputJsonValue },
    });

    return NextResponse.json({ ok: true });
}

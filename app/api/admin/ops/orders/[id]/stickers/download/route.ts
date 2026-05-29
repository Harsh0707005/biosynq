import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import {
    getStickerAsset,
    parseOrderStickerAssets,
    type StickerSide,
} from '@/lib/ops/stickerAssets';
import { getPresignedDownloadUrl } from '@/lib/storage/s3';
import { stickerDownloadFilename } from '@/lib/storage/orderStickerS3';

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const side = req.nextUrl.searchParams.get('side');
    if (side !== 'front' && side !== 'back') {
        return NextResponse.json({ error: 'side must be front or back' }, { status: 400 });
    }

    const order = await prisma.order.findUnique({
        where: { id },
        select: {
            stickerAssets: true,
            user: { select: { uvPatientId: true } },
        },
    });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const asset = getStickerAsset(parseOrderStickerAssets(order.stickerAssets), side as StickerSide);
    if (asset.status !== 'ready' || !asset.s3Key) {
        return NextResponse.json(
            { error: asset.status === 'processing' ? 'Still generating' : 'Sticker PDF not ready' },
            { status: 404 },
        );
    }

    const uvPatientId = order.user.uvPatientId ?? 'UV-2026-0000';
    const url = await getPresignedDownloadUrl(asset.s3Key);
    const filename = stickerDownloadFilename(uvPatientId, side as StickerSide);

    return NextResponse.json({ url, filename });
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import {
    getStickerAsset,
    parseOrderStickerAssets,
} from '@/lib/ops/stickerAssets';
import { getPresignedDownloadUrl } from '@/lib/storage/s3';
import { stickerDownloadFilename } from '@/lib/storage/orderStickerS3';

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
            user: { select: { uvPatientId: true } },
        },
    });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const assets = parseOrderStickerAssets(order.stickerAssets);
    const asset = getStickerAsset(assets, 'combined');
    if (asset.status !== 'ready' || !asset.s3Key) {
        return NextResponse.json(
            { error: asset.status === 'processing' ? 'Still generating' : 'Sticker PDF not ready' },
            { status: 404 },
        );
    }

    const uvPatientId = order.user.uvPatientId ?? 'UV-2026-0000';
    const url = await getPresignedDownloadUrl(asset.s3Key);
    const filename = stickerDownloadFilename(uvPatientId, 'combined');

    return NextResponse.json({ url, filename });
}

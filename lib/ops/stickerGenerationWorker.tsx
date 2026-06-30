import React from 'react';
import { renderToBuffer } from '@react-pdf/renderer';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { ensureUvPatientId } from '@/lib/patient/allocateUvPatientId';
import { buildSachetBackData, buildSachetFrontData } from '@/lib/ops/stickerData';
import { generateSachetFrontMessages } from '@/lib/ops/generateSachetFrontMessages';
import { parsePaidStackSnapshot, buildPaidStackSnapshot, kitDaysFromStackItems } from '@/lib/ops/paidStackSnapshot';
import type { OpsStackItem } from '@/lib/ops/skuOpsMeta';
import {
    parseOrderStickerAssets,
    setStickerAsset,
    type StickerSide,
} from '@/lib/ops/stickerAssets';
import { SachetStickerDocument } from '@/lib/pdf/SachetStickerDocument';
import { isS3Configured, uploadToS3 } from '@/lib/storage/s3';
import { buildOrderStickerS3Key } from '@/lib/storage/orderStickerS3';

const COMBINED_SIDE: StickerSide = 'combined';

export function dispatchStickerGeneration(orderId: string): void {
    _processStickerGeneration(orderId).catch(async (err) => {
        console.error(`[StickerGen] Unhandled error order=${orderId}:`, err);
        await markStickerFailed(
            orderId,
            err instanceof Error ? err.message : 'Unexpected error during sticker generation',
        ).catch(() => {});
    });
}

async function markStickerFailed(orderId: string, message: string) {
    const order = await prisma.order.findUnique({
        where: { id: orderId },
        select: { stickerAssets: true },
    });
    const assets = parseOrderStickerAssets(order?.stickerAssets);
    const next = setStickerAsset(assets, COMBINED_SIDE, {
        status: 'failed',
        error: message,
    });
    await prisma.order.update({
        where: { id: orderId },
        data: { stickerAssets: next as unknown as Prisma.InputJsonValue },
    });
}

async function _processStickerGeneration(orderId: string): Promise<void> {
    await ensureSkuMasterLoaded();

    const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: { user: { select: { id: true, name: true } } },
    });
    if (!order) return;

    let snapshot = parsePaidStackSnapshot(order.paidStackSnapshot);
    if (!snapshot) {
        // Fall back to the latest approved IPD stack when no paid checkout snapshot exists.
        const ipd = await prisma.iPD.findFirst({
            where: {
                userId: order.userId,
                state: { in: ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW'] },
            },
            orderBy: { version: 'desc' },
            select: { clinicalEvaluation: true },
        });
        const ce = (ipd?.clinicalEvaluation ?? {}) as Record<string, unknown>;
        const stackRaw = ce.stack as { mandatory?: unknown[]; optional?: unknown[] } | undefined;
        const mandatory = (Array.isArray(stackRaw?.mandatory) ? stackRaw.mandatory : []) as OpsStackItem[];
        const optional = (Array.isArray(stackRaw?.optional) ? stackRaw.optional : []) as OpsStackItem[];
        if (mandatory.length === 0) {
            await markStickerFailed(orderId, 'No supplement stack found on paid snapshot or IPD.');
            return;
        }
        snapshot = buildPaidStackSnapshot({ mandatory, optional, selectedOptionalSkuCodes: [] });
    }

    const patientId = await ensureUvPatientId(order.userId);
    const firstName = order.user.name.trim().split(/\s+/)[0] || 'there';

    try {
        const dayMessages = await generateSachetFrontMessages({
            snapshot,
            firstName,
            customerName: order.user.name,
        });
        const frontData = buildSachetFrontData({
            snapshot,
            patientId,
            customerName: order.user.name,
            dayMessages,
        });
        const backData = buildSachetBackData(snapshot, patientId);

        if (backData.days[0]?.slots.length === 0) {
            await markStickerFailed(orderId, 'No supplements in paid stack for sticker back.');
            return;
        }

        const pdfBuffer = Buffer.from(
            await renderToBuffer(
                <SachetStickerDocument frontData={frontData} backData={backData} />,
            ),
        );

        if (!isS3Configured()) {
            await markStickerFailed(
                orderId,
                'S3 is not configured. Set AWS_S3_BUCKET and credentials.',
            );
            return;
        }

        const s3Key = buildOrderStickerS3Key(orderId, patientId, COMBINED_SIDE);
        await uploadToS3({
            key: s3Key,
            body: pdfBuffer,
            contentType: 'application/pdf',
        });

        const assets = parseOrderStickerAssets(order.stickerAssets);
        const next = setStickerAsset(assets, COMBINED_SIDE, {
            status: 'ready',
            s3Key,
            error: null,
            generatedAt: new Date().toISOString(),
            kitDays: snapshot.kitDays,
        });

        await prisma.order.update({
            where: { id: orderId },
            data: { stickerAssets: next as unknown as Prisma.InputJsonValue },
        });
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Sticker generation failed';
        await markStickerFailed(orderId, message);
    }
}

export async function enqueueStickerGeneration(
    orderId: string,
): Promise<{ started: boolean; error?: string }> {
    const order = await prisma.order.findUnique({
        where: { id: orderId },
        select: { stickerAssets: true },
    });
    if (!order) return { started: false, error: 'Order not found' };

    const assets = parseOrderStickerAssets(order.stickerAssets);
    const current = assets[COMBINED_SIDE];
    if (current?.status === 'processing') {
        return { started: false, error: 'Generation already in progress' };
    }

    const next = setStickerAsset(assets, COMBINED_SIDE, {
        status: 'processing',
        error: null,
        s3Key: null,
    });
    await prisma.order.update({
        where: { id: orderId },
        data: { stickerAssets: next as unknown as Prisma.InputJsonValue },
    });

    dispatchStickerGeneration(orderId);
    return { started: true };
}

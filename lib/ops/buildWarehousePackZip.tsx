import { renderToBuffer } from '@react-pdf/renderer';
import { getOrderOpsContext } from '@/lib/ops/getOrderOpsContext';
import { ensureIngredientMasterLoaded } from '@/lib/ops/ingredientMasterLoader';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { buildPackingWorkbook, buildPickingWorkbook } from '@/lib/ops/excelPickPackSheets';
import { buildBoxInsertData } from '@/lib/ops/boxInsertData';
import { buildOuterBoxStickerData } from '@/lib/ops/outerBoxStickerData';
import { BoxInsertDocument } from '@/lib/pdf/BoxInsertDocument';
import { OuterBoxStickerDocument } from '@/lib/pdf/OuterBoxStickerDocument';
import { ensureUvPatientId } from '@/lib/patient/allocateUvPatientId';
import { getStickerAsset, parseOrderStickerAssets } from '@/lib/ops/stickerAssets';
import { stickerDownloadFilename } from '@/lib/storage/orderStickerS3';
import { downloadFromS3, isStoredS3Key } from '@/lib/storage/s3';
import { prisma } from '@/lib/prisma/db';
import {
    WAREHOUSE_PACK_BOX_INSERT,
    WAREHOUSE_PACK_OPS_USE,
    WAREHOUSE_PACK_STICKERS,
    createWarehousePackZip,
    sanitizeOpsFilenamePart,
} from '@/lib/ops/warehousePackZip';

export type WarehousePackZipResult =
    | { ok: true; buffer: Buffer; filename: string; rootName: string }
    | { ok: false; status: number; error: string };

export async function buildWarehousePackZipForOrder(orderId: string): Promise<WarehousePackZipResult> {
    await Promise.all([ensureSkuMasterLoaded(), ensureIngredientMasterLoaded()]);

    const ctx = await getOrderOpsContext(orderId);
    if (!ctx) return { ok: false, status: 404, error: 'Order not found' };

    if (!ctx.stack.mandatory.length && !ctx.stack.optional.length) {
        return {
            ok: false,
            status: 400,
            error: 'No supplement stack on this order. Doctor-approved IPD required.',
        };
    }

    const order = await prisma.order.findUnique({
        where: { id: orderId },
        select: {
            userId: true,
            dispatchedAt: true,
            amount: true,
            originalAmount: true,
            discountAmount: true,
            stickerAssets: true,
        },
    });
    if (!order) return { ok: false, status: 404, error: 'Order not found' };

    const uvPatientId = await ensureUvPatientId(order.userId);
    const safeOrderId = sanitizeOpsFilenamePart(ctx.order.uvOrderId);
    const safePatientId = sanitizeOpsFilenamePart(uvPatientId);

    const pack = createWarehousePackZip(ctx.order.uvOrderId);
    const notes: string[] = [];

    const [pickingBuf, packingBuf] = await Promise.all([
        buildPickingWorkbook({
            uvOrderId: ctx.order.uvOrderId,
            uvPatientId,
            customerName: ctx.user.name,
            planMonth: ctx.planMonth,
            dispatchDate: order.dispatchedAt ?? null,
            mandatory: ctx.stack.mandatory,
            optional: ctx.stack.optional,
        }),
        buildPackingWorkbook({
            uvOrderId: ctx.order.uvOrderId,
            uvPatientId,
            customerName: ctx.user.name,
            planMonth: ctx.planMonth,
            dispatchDate: order.dispatchedAt ?? null,
            mandatory: ctx.stack.mandatory,
            optional: ctx.stack.optional,
        }),
    ]);
    pack.addFile(WAREHOUSE_PACK_OPS_USE, `UVERAA_Picking_Sheet_${safeOrderId}.xlsx`, Buffer.from(pickingBuf));
    pack.addFile(WAREHOUSE_PACK_OPS_USE, `UVERAA_Packing_Sheet_${safeOrderId}.xlsx`, Buffer.from(packingBuf));

    const mrp = order.originalAmount ?? order.amount + (order.discountAmount ?? 0);
    const outerData = buildOuterBoxStickerData({
        customerName: ctx.user.name,
        planMonth: ctx.planMonth,
        kitId: uvPatientId,
        orderDate: ctx.order.createdAt,
        mandatory: ctx.stack.mandatory,
        optional: ctx.stack.optional,
        mrp,
        mfgDate: new Date(),
    });
    if (outerData) {
        const outerBuf = await renderToBuffer(<OuterBoxStickerDocument data={outerData} />);
        pack.addFile(WAREHOUSE_PACK_STICKERS, `UVERAA_OuterBox_Sticker_${safePatientId}.pdf`, outerBuf);
    } else {
        notes.push('Outer box sticker: no supplement stack available.');
    }

    const boxInsertData = buildBoxInsertData({
        customerName: ctx.user.name,
        orderId: ctx.order.uvOrderId,
        orderDate: ctx.order.createdAt,
        mandatory: ctx.stack.mandatory,
        optional: ctx.stack.optional,
    });
    if (boxInsertData) {
        const boxInsertBuf = await renderToBuffer(<BoxInsertDocument data={boxInsertData} />);
        pack.addFile(WAREHOUSE_PACK_BOX_INSERT, `UVERAA_Box_Insert_${safeOrderId}.pdf`, boxInsertBuf);
    } else {
        notes.push('Box insert: no supplement stack available.');
    }

    const stickerAssets = parseOrderStickerAssets(order.stickerAssets);
    const sachet = getStickerAsset(stickerAssets, 'combined');
    if (sachet.status === 'ready' && sachet.s3Key) {
        const sachetBuf = await downloadFromS3(sachet.s3Key);
        pack.addFile(WAREHOUSE_PACK_STICKERS, stickerDownloadFilename(uvPatientId, 'combined'), sachetBuf);
    } else if (sachet.status === 'processing') {
        notes.push('Sachet sticker sheets: still generating — re-run "Download all" once ready.');
    } else {
        notes.push('Sachet sticker sheets: not generated yet — click "Generate" above, then re-run "Download all".');
    }

    const healthReport = await prisma.healthReport.findFirst({
        where: { userId: order.userId },
        orderBy: { createdAt: 'desc' },
        select: { nutrientPlan: true },
    });
    const nutrientPlan = healthReport?.nutrientPlan as Record<string, unknown> | null;
    const userReport = nutrientPlan?.userReport as Record<string, unknown> | undefined;
    let healthHtml = userReport?.htmlContent as string | undefined;
    const templateVersion = userReport?.templateVersion as number | undefined;
    if (healthHtml && (templateVersion ?? 1) < 4) healthHtml = undefined;
    if (healthHtml) {
        pack.addFile(WAREHOUSE_PACK_BOX_INSERT, `Uveraa_Health_Report_${safePatientId}.html`, healthHtml);
    } else {
        notes.push('Health report: not generated yet for this user.');
    }

    const thyrocareBooked = await prisma.bloodReport.findFirst({
        where: { userId: order.userId, reportType: 'thyrocare' },
        select: { id: true },
    });

    if (thyrocareBooked) {
        const bloodReports = await prisma.bloodReport.findMany({
            where: { userId: order.userId, reportType: 'thyrocare', fileUrl: { not: null } },
            orderBy: { createdAt: 'desc' },
            select: { fileUrl: true, reportType: true, createdAt: true },
        });
        if (bloodReports.length) {
            for (const [i, br] of bloodReports.entries()) {
                const fileUrl = br.fileUrl as string;
                const dateStr = br.createdAt.toISOString().slice(0, 10);
                const label = bloodReports.length > 1 ? `_${i + 1}` : '';
                try {
                    let bytes: Buffer;
                    let ext = 'pdf';
                    if (isStoredS3Key(fileUrl)) {
                        bytes = await downloadFromS3(fileUrl);
                        ext = fileUrl.split('.').pop() || 'pdf';
                    } else {
                        const res = await fetch(fileUrl);
                        if (!res.ok) throw new Error(`HTTP ${res.status}`);
                        bytes = Buffer.from(await res.arrayBuffer());
                        const guessed = fileUrl.split('?')[0].split('.').pop();
                        if (guessed && guessed.length <= 4) ext = guessed;
                    }
                    pack.addFile(
                        WAREHOUSE_PACK_BOX_INSERT,
                        `Blood_Report_${safePatientId}_${dateStr}${label}.${ext}`,
                        bytes,
                    );
                } catch (e) {
                    notes.push(
                        `Blood report (${br.reportType}, ${dateStr}): could not fetch — ${e instanceof Error ? e.message : 'unknown error'}.`,
                    );
                }
            }
        } else {
            notes.push('Blood report: Thyrocare booked but no file on record yet.');
        }
    }

    if (notes.length) {
        pack.addReadme(notes.join('\n'));
    }

    const buffer = await pack.zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    return {
        ok: true,
        buffer,
        filename: `UVERAA_Order_Docs_${safeOrderId}.zip`,
        rootName: pack.rootName,
    };
}

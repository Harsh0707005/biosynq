import { NextRequest, NextResponse } from 'next/server';
import { renderToBuffer } from '@react-pdf/renderer';
import JSZip from 'jszip';
import { getAdminSession } from '@/lib/auth/adminSession';
import { getOrderOpsContext } from '@/lib/ops/getOrderOpsContext';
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
        select: {
            userId: true,
            dispatchedAt: true,
            amount: true,
            originalAmount: true,
            discountAmount: true,
            stickerAssets: true,
        },
    });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const uvPatientId = await ensureUvPatientId(order.userId);
    const safeOrderId = ctx.order.uvOrderId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safePatientId = uvPatientId.replace(/[^a-zA-Z0-9_-]/g, '_');

    const zip = new JSZip();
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
    zip.file(`UVERAA_Picking_Sheet_${safeOrderId}.xlsx`, pickingBuf);
    zip.file(`UVERAA_Packing_Sheet_${safeOrderId}.xlsx`, packingBuf);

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
        zip.file(`UVERAA_OuterBox_Sticker_${safePatientId}.pdf`, outerBuf);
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
        zip.file(`UVERAA_Box_Insert_${safeOrderId}.pdf`, boxInsertBuf);
    } else {
        notes.push('Box insert: no supplement stack available.');
    }

    const stickerAssets = parseOrderStickerAssets(order.stickerAssets);
    const sachet = getStickerAsset(stickerAssets, 'combined');
    if (sachet.status === 'ready' && sachet.s3Key) {
        const sachetBuf = await downloadFromS3(sachet.s3Key);
        zip.file(stickerDownloadFilename(uvPatientId, 'combined'), sachetBuf);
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
        zip.file(`Uveraa_Health_Report_${safePatientId}.html`, healthHtml);
    } else {
        notes.push('Health report: not generated yet for this user.');
    }

    const bloodReports = await prisma.bloodReport.findMany({
        where: { userId: order.userId, fileUrl: { not: null } },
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
                zip.file(`Blood_Report_${safePatientId}_${dateStr}${label}.${ext}`, bytes);
            } catch (e) {
                notes.push(
                    `Blood report (${br.reportType}, ${dateStr}): could not fetch — ${e instanceof Error ? e.message : 'unknown error'}.`,
                );
            }
        }
    } else {
        notes.push('Blood report: none on file for this user.');
    }

    if (notes.length) {
        zip.file('README_MISSING_DOCS.txt', notes.join('\n'));
    }

    const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });

    return new NextResponse(zipBuffer as unknown as ReadableStream, {
        headers: {
            'Content-Type': 'application/zip',
            'Content-Disposition': `attachment; filename="UVERAA_Order_Docs_${safeOrderId}.zip"`,
        },
    });
}

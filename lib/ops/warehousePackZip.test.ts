/**
 * Warehouse pack zip layout — generates real picking/packing/box-insert/outer-box files.
 * Run: npx tsx --test lib/ops/warehousePackZip.test.ts
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import JSZip from 'jszip';
import { renderToBuffer } from '@react-pdf/renderer';
import { ensureIngredientMasterLoaded } from '@/lib/ops/ingredientMasterLoader';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { buildPackingWorkbook, buildPickingWorkbook } from '@/lib/ops/excelPickPackSheets';
import { buildBoxInsertData } from '@/lib/ops/boxInsertData';
import { buildOuterBoxStickerData } from '@/lib/ops/outerBoxStickerData';
import { BoxInsertDocument } from '@/lib/pdf/BoxInsertDocument';
import { OuterBoxStickerDocument } from '@/lib/pdf/OuterBoxStickerDocument';
import type { OpsStackItem } from '@/lib/ops/skuOpsMeta';
import {
    WAREHOUSE_PACK_BOX_INSERT,
    WAREHOUSE_PACK_FOLDERS,
    WAREHOUSE_PACK_OPS_USE,
    WAREHOUSE_PACK_STICKERS,
    createWarehousePackZip,
    warehousePackRootName,
} from '@/lib/ops/warehousePackZip';

const SAMPLE_STACK: OpsStackItem[] = [
    {
        skuCode: 'UV-MG-BIS-200MG',
        name: 'Magnesium Bisglycinate',
        dosagePerDay: '1 capsule',
        frequency: 'DAILY',
        timing: 'Before Bedtime',
        durationDays: 30,
        tier: 'mandatory',
    },
];

function zipTree(zip: JSZip): { dirs: string[]; files: string[] } {
    const dirs: string[] = [];
    const files: string[] = [];
    for (const [path, entry] of Object.entries(zip.files)) {
        if (entry.dir) dirs.push(path.replace(/\/$/, ''));
        else files.push(path);
    }
    return { dirs: dirs.sort(), files: files.sort() };
}

describe('warehouse pack zip layout', () => {
    before(async () => {
        await Promise.all([ensureSkuMasterLoaded(), ensureIngredientMasterLoaded()]);
    });

    it('names the parent folder from the UV order id', () => {
        assert.equal(
            warehousePackRootName('UV-ORD-20260820-00001'),
            'UVERAA_Warehouse_Pack_UV-ORD-20260820-00001',
        );
    });

    it('creates exactly one parent folder and three subfolders', () => {
        const pack = createWarehousePackZip('UV-ORD-TEST-1');
        const { dirs } = zipTree(pack.zip);
        const root = pack.rootName;
        assert.deepEqual(
            dirs.filter((d) => d === root || d.startsWith(`${root}/`)).sort(),
            [
                root,
                `${root}/${WAREHOUSE_PACK_BOX_INSERT}`,
                `${root}/${WAREHOUSE_PACK_OPS_USE}`,
                `${root}/${WAREHOUSE_PACK_STICKERS}`,
            ].sort(),
        );
        assert.deepEqual([...WAREHOUSE_PACK_FOLDERS].sort(), ['Box Insert', 'Ops Use', 'Stickers']);
    });

    it('generates a sample pack with the expected files, including Thyrocare blood report', async () => {
        const uvOrderId = 'UV-ORD-20260820-00001';
        const uvPatientId = 'UV-PAT-TEST01';
        const pack = createWarehousePackZip(uvOrderId);

        const [pickingBuf, packingBuf] = await Promise.all([
            buildPickingWorkbook({
                uvOrderId,
                uvPatientId,
                customerName: 'Test Patient',
                planMonth: 'Month 1',
                dispatchDate: null,
                mandatory: SAMPLE_STACK,
                optional: [],
            }),
            buildPackingWorkbook({
                uvOrderId,
                uvPatientId,
                customerName: 'Test Patient',
                planMonth: 'Month 1',
                dispatchDate: null,
                mandatory: SAMPLE_STACK,
                optional: [],
            }),
        ]);
        pack.addFile(WAREHOUSE_PACK_OPS_USE, `UVERAA_Picking_Sheet_${uvOrderId}.xlsx`, Buffer.from(pickingBuf));
        pack.addFile(WAREHOUSE_PACK_OPS_USE, `UVERAA_Packing_Sheet_${uvOrderId}.xlsx`, Buffer.from(packingBuf));

        const boxInsertData = buildBoxInsertData({
            customerName: 'Test Patient',
            orderId: uvOrderId,
            orderDate: new Date('2026-08-20'),
            mandatory: SAMPLE_STACK,
            optional: [],
        });
        assert.ok(boxInsertData);
        const boxInsertBuf = await renderToBuffer(
            createElement(BoxInsertDocument, { data: boxInsertData }) as Parameters<typeof renderToBuffer>[0],
        );
        pack.addFile(WAREHOUSE_PACK_BOX_INSERT, `UVERAA_Box_Insert_${uvOrderId}.pdf`, boxInsertBuf);
        pack.addFile(WAREHOUSE_PACK_BOX_INSERT, `Uveraa_Health_Report_${uvPatientId}.html`, '<html>health</html>');
        pack.addFile(WAREHOUSE_PACK_BOX_INSERT, `Blood_Report_${uvPatientId}_2026-08-20.pdf`, Buffer.from('%PDF-1.4 thyrocare'));

        const outerData = buildOuterBoxStickerData({
            customerName: 'Test Patient',
            planMonth: 'Month 1',
            kitId: uvPatientId,
            orderDate: new Date('2026-08-20'),
            mandatory: SAMPLE_STACK,
            optional: [],
            mrp: 4999,
            mfgDate: new Date('2026-08-20'),
        });
        assert.ok(outerData);
        const outerBuf = await renderToBuffer(
            createElement(OuterBoxStickerDocument, { data: outerData }) as Parameters<typeof renderToBuffer>[0],
        );
        pack.addFile(WAREHOUSE_PACK_STICKERS, `UVERAA_OuterBox_Sticker_${uvPatientId}.pdf`, outerBuf);
        pack.addFile(WAREHOUSE_PACK_STICKERS, `SACHET_SHEETS_${uvPatientId}.pdf`, Buffer.from('%PDF-1.4 sachet'));

        const buffer = await pack.zip.generateAsync({ type: 'nodebuffer' });
        const extracted = await JSZip.loadAsync(buffer);
        const { files, dirs } = zipTree(extracted);
        const root = pack.rootName;

        assert.equal(dirs.filter((d) => d.split('/').length === 1).length, 1);
        assert.ok(dirs.includes(`${root}/${WAREHOUSE_PACK_BOX_INSERT}`));
        assert.ok(dirs.includes(`${root}/${WAREHOUSE_PACK_STICKERS}`));
        assert.ok(dirs.includes(`${root}/${WAREHOUSE_PACK_OPS_USE}`));

        assert.ok(files.includes(`${root}/Box Insert/UVERAA_Box_Insert_${uvOrderId}.pdf`));
        assert.ok(files.includes(`${root}/Box Insert/Uveraa_Health_Report_${uvPatientId}.html`));
        assert.ok(files.includes(`${root}/Box Insert/Blood_Report_${uvPatientId}_2026-08-20.pdf`));
        assert.ok(files.includes(`${root}/Stickers/UVERAA_OuterBox_Sticker_${uvPatientId}.pdf`));
        assert.ok(files.includes(`${root}/Stickers/SACHET_SHEETS_${uvPatientId}.pdf`));
        assert.ok(files.includes(`${root}/Ops Use/UVERAA_Picking_Sheet_${uvOrderId}.xlsx`));
        assert.ok(files.includes(`${root}/Ops Use/UVERAA_Packing_Sheet_${uvOrderId}.xlsx`));

        const boxInsertPdf = await extracted.file(`${root}/Box Insert/UVERAA_Box_Insert_${uvOrderId}.pdf`)!.async('uint8array');
        const pickingXlsx = await extracted.file(`${root}/Ops Use/UVERAA_Picking_Sheet_${uvOrderId}.xlsx`)!.async('uint8array');
        assert.ok(boxInsertPdf.length > 1000, 'box insert PDF should be a real generated document');
        assert.ok(pickingXlsx.length > 1000, 'picking sheet should be a real workbook');
    });

    it('omits blood report files when the order was not booked with Thyrocare', async () => {
        const pack = createWarehousePackZip('UV-ORD-UPLOAD-ONLY');
        pack.addFile(WAREHOUSE_PACK_BOX_INSERT, 'UVERAA_Box_Insert_UV-ORD-UPLOAD-ONLY.pdf', Buffer.from('%PDF'));
        pack.addFile(WAREHOUSE_PACK_BOX_INSERT, 'Uveraa_Health_Report_UV-PAT.html', '<html/>');
        const buffer = await pack.zip.generateAsync({ type: 'nodebuffer' });
        const extracted = await JSZip.loadAsync(buffer);
        const { files } = zipTree(extracted);
        assert.equal(files.some((f) => f.includes('Blood_Report')), false);
        assert.ok(files.some((f) => f.includes('Uveraa_Health_Report')));
    });
});

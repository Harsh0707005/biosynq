/**
 * Generates UVERAA Picking Sheet and Packing Sheet Excel workbooks
 * using ExcelJS. Format matches the sample UVERAA_Picking_and_Packing_Sheet_Daywise.xlsx.
 */

import ExcelJS from 'exceljs';
import { stackItemsToPickLines } from '@/lib/ops/skuOpsMeta';
import { stickerColorLabel } from '@/lib/ops/stickerSkuDisplay';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import type { OpsStackItem, TimingSlotId } from '@/lib/ops/skuOpsMeta';
import type { SkuEntry } from '@/lib/pricing/skuMasterTypes';

// ── Constants ──────────────────────────────────────────────────────────────────

const KIT_DAYS = 30;

type FrequencyCode =
    | 'DAILY'
    | 'EOD'
    | 'E3D'
    | 'WEEKLY'
    | 'TWICE_WEEKLY'
    | 'TWICE_DAILY'
    | 'SPECIFIC';

type ExtSlot = TimingSlotId;

const DURING_WORKOUT_SKUS = new Set(['UV-ELECTRO-AMINO', 'UV-ELECTRO-SACHET']);

const FREQ_CODE_LABEL: Record<FrequencyCode, string> = {
    DAILY: 'DAILY',
    EOD: 'EOD',
    E3D: 'E3D',
    WEEKLY: 'WEEKLY',
    TWICE_WEEKLY: 'TWICE_WEEKLY',
    TWICE_DAILY: 'TWICE_DAILY',
    SPECIFIC: 'SPECIFIC',
};

const FREQ_SHORT: Record<FrequencyCode, string> = {
    DAILY: 'Daily',
    EOD: 'EOD',
    E3D: 'E3D',
    WEEKLY: 'Weekly',
    TWICE_WEEKLY: '2×Wkly',
    TWICE_DAILY: '2×Daily',
    SPECIFIC: 'Spec',
};

const PACKING_SLOT_ORDER: ExtSlot[] = [
    'EMPTY_STOMACH',
    'WITH_BREAKFAST',
    'DURING_WORKOUT',
    'POST_WORKOUT',
    'WITH_DINNER',
    'BEDTIME',
];

const SLOT_LABEL_PACK: Record<ExtSlot, string> = {
    EMPTY_STOMACH: 'EMPTY STOMACH',
    WITH_BREAKFAST: 'AFTER BREAKFAST',
    DURING_WORKOUT: 'DURING WORKOUT',
    POST_WORKOUT: 'AFTER WORKOUT',
    WITH_DINNER: 'AFTER DINNER',
    BEDTIME: 'BEFORE BEDTIME',
    WITH_LUNCH: 'AFTER BREAKFAST',
};

const SLOT_LABEL_PICK: Record<ExtSlot, string> = {
    EMPTY_STOMACH: 'Empty Stomach',
    WITH_BREAKFAST: 'After Breakfast',
    DURING_WORKOUT: 'During Workout',
    POST_WORKOUT: 'After Workout',
    WITH_DINNER: 'After Dinner',
    BEDTIME: 'Before Bedtime',
    WITH_LUNCH: 'After Breakfast',
};

// ── Helpers ────────────────────────────────────────────────────────────────────

function formAbbr(form: string): string {
    if (form === 'Tablet') return 'TAB';
    if (form === 'Capsule') return 'CAP';
    if (form === 'Softgel') return 'SGl';
    if (form === 'Powder') return 'PWD';
    if (form === 'Sachet') return 'SACHET';
    if (form === 'Gummy') return 'GUMMY';
    return form.toUpperCase().slice(0, 5);
}

function getExtSlot(skuCode: string, baseSlot: TimingSlotId): ExtSlot {
    if (DURING_WORKOUT_SKUS.has(skuCode)) return 'DURING_WORKOUT';
    if (baseSlot === 'WITH_LUNCH') return 'WITH_BREAKFAST';
    return baseSlot;
}

function inferFrequency(item: OpsStackItem, dailyUnits: number, protocolDays: number): FrequencyCode {
    const raw = String(item.frequency || item.dosagePerDay || item.dosage || '')
        .toLowerCase()
        .trim();

    if (dailyUnits >= 2 || /twice\s*daily|2x\s*daily|bid/.test(raw)) return 'TWICE_DAILY';
    if (/\beod\b|every\s*other\s*day|alternate\s*day/.test(raw)) return 'EOD';
    if (/\be3d\b|every\s*3\s*days|every\s*third\s*day/.test(raw)) return 'E3D';
    if (/twice\s*weekly|twice\s*a\s*week|2x\s*week/.test(raw)) return 'TWICE_WEEKLY';
    if (/\bweekly\b|once\s*a\s*week|once\s*weekly/.test(raw)) return 'WEEKLY';

    // Ratio-based fallback
    if (protocolDays > 0 && protocolDays < KIT_DAYS - 2) {
        if (Math.abs(protocolDays - KIT_DAYS / 2) <= 1) return 'EOD';
        if (Math.abs(protocolDays - KIT_DAYS / 3) <= 1) return 'E3D';
        if (Math.abs(protocolDays - KIT_DAYS / 7) <= 1) return 'WEEKLY';
        if (Math.abs(protocolDays - (KIT_DAYS * 2) / 7) <= 1) return 'TWICE_WEEKLY';
        return 'SPECIFIC';
    }

    return 'DAILY';
}

function buildDaySchedule(freq: FrequencyCode, protocolDays: number, kitDays: number): (0 | 1)[] {
    const days = new Array<0 | 1>(kitDays).fill(0);

    switch (freq) {
        case 'DAILY':
        case 'TWICE_DAILY':
            days.fill(1);
            break;
        case 'EOD':
            for (let i = 0; i < kitDays; i += 2) days[i] = 1;
            break;
        case 'E3D':
            for (let i = 0; i < kitDays; i += 3) days[i] = 1;
            break;
        case 'WEEKLY':
            for (let i = 0; i < kitDays; i += 7) days[i] = 1;
            break;
        case 'TWICE_WEEKLY':
            for (let w = 0; w < Math.floor(kitDays / 7); w++) {
                const d1 = w * 7;
                const d2 = w * 7 + 3;
                if (d1 < kitDays) days[d1] = 1;
                if (d2 < kitDays) days[d2] = 1;
            }
            break;
        case 'SPECIFIC':
            for (let i = 0; i < Math.min(protocolDays, kitDays); i++) days[i] = 1;
            break;
    }

    return days;
}

function timingSlotDisplay(freq: FrequencyCode, slot: ExtSlot, dailyUnits: number): string {
    if (freq === 'TWICE_DAILY') {
        return `${SLOT_LABEL_PICK['WITH_BREAKFAST']} ×1 + ${SLOT_LABEL_PICK['WITH_DINNER']} ×1`;
    }
    return `${SLOT_LABEL_PICK[slot] ?? slot} ×${dailyUnits}`;
}

function fmtDate(d: Date | null | undefined): string {
    if (!d) return '—';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ── Colour helpers ─────────────────────────────────────────────────────────────

const C = {
    BRAND: '0F172A',    // slate-900 — title bg
    HEADER: '1E3A5F',   // deep navy — col header bg
    WARNING_BG: 'FEF3C7',
    WARNING_FG: '92400E',
    TOTAL_BG: 'CBD5E1', // slate-300
    ALT_ROW: 'F8FAFC',  // slate-50
    PACK_SLOT_BG: '1E3A5F', // same as HEADER
    PACK_SUB_BG: '334155', // slate-700
    ZERO_FG: 'CBD5E1',
    ONE_FG: '0F172A',
} as const;

function hfont(bold = false, size = 10, color = 'FFFFFF'): Partial<ExcelJS.Font> {
    return { bold, size, color: { argb: `FF${color}` }, name: 'Calibri' };
}

function dfont(bold = false, size = 10, color = '0F172A'): Partial<ExcelJS.Font> {
    return { bold, size, color: { argb: `FF${color}` }, name: 'Calibri' };
}

function fill(hex: string): ExcelJS.Fill {
    return { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${hex}` } };
}

function border(style: ExcelJS.BorderStyle = 'thin'): Partial<ExcelJS.Borders> {
    const s = { style };
    return { top: s, bottom: s, left: s, right: s };
}

function align(
    h: ExcelJS.Alignment['horizontal'] = 'left',
    v: ExcelJS.Alignment['vertical'] = 'middle',
    wrap = false,
): Partial<ExcelJS.Alignment> {
    return { horizontal: h, vertical: v, wrapText: wrap };
}

// ── Input shape ────────────────────────────────────────────────────────────────

export interface PickPackInput {
    uvOrderId: string;
    uvPatientId: string;
    customerName: string;
    planMonth: string;
    dispatchDate: Date | null;
    mandatory: OpsStackItem[];
    optional: OpsStackItem[];
    kitDays?: number;
}

// ── Picking Sheet Workbook ─────────────────────────────────────────────────────

export async function buildPickingWorkbook(input: PickPackInput): Promise<ExcelJS.Buffer> {
    const master = getSkuMaster();
    const allItems = [...input.mandatory, ...input.optional];
    const pickLines = stackItemsToPickLines(input.mandatory, input.optional);
    const kitDays = input.kitDays ?? KIT_DAYS;

    // Build enriched rows
    interface PickRow {
        num: number;
        skuCode: string;
        userDisplayName: string;
        colorBadge: string;
        form: string;
        freqCode: FrequencyCode;
        dailyUnits: number;
        activeDays: number;
        totalUnits: number;
        timingSlot: string;
        durationAlert: string;
        notes: string;
    }

    const rows: PickRow[] = [];
    let rowNum = 1;

    for (const line of pickLines) {
        const sku = master[line.skuCode] as SkuEntry | undefined;
        const rawItem = allItems.find(
            (i) =>
                String(i.skuCode ?? '') === line.skuCode ||
                String(i.name ?? '').toLowerCase().includes(line.supplement.toLowerCase().slice(0, 8)),
        );

        const freqCode = inferFrequency(rawItem ?? {}, line.dailyUnits, line.protocolDays);
        const extSlot = getExtSlot(line.skuCode, line.timingSlot);
        const timingSlot = timingSlotDisplay(freqCode, extSlot, line.dailyUnits);

        const activeDays = line.protocolDays;
        const totalUnits = line.qty;

        const displayName = sku?.displayName ?? line.supplement;
        const subText = sku?.subText ?? rawItem?.category ?? '';
        const userDisplayName = subText ? `${displayName} – ${subText}` : displayName;
        const colorBadge = sku ? stickerColorLabel(sku) : '—';
        const form = formAbbr(line.form);

        const notes =
            freqCode === 'SPECIFIC' ? `Days 1–${activeDays} only` : '';

        rows.push({
            num: rowNum++,
            skuCode: line.skuCode,
            userDisplayName,
            colorBadge,
            form,
            freqCode,
            dailyUnits: line.dailyUnits,
            activeDays,
            totalUnits,
            timingSlot,
            durationAlert: '—',
            notes,
        });
    }

    const totalSkus = rows.length;
    const grandTotal = rows.reduce((s, r) => s + r.totalUnits, 0);

    // ── Build workbook ──────────────────────────────────────────────────────────
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Picking Sheet');

    // Column widths (A-L)
    ws.getColumn(1).width = 4;   // #
    ws.getColumn(2).width = 22;  // SKU ID
    ws.getColumn(3).width = 30;  // User Display Name
    ws.getColumn(4).width = 16;  // Color Badge
    ws.getColumn(5).width = 6;   // Form
    ws.getColumn(6).width = 14;  // Frequency
    ws.getColumn(7).width = 10;  // Units/Active Day
    ws.getColumn(8).width = 10;  // Active Days
    ws.getColumn(9).width = 11;  // Total Units
    ws.getColumn(10).width = 28; // Timing Slot(s)
    ws.getColumn(11).width = 18; // Duration Alert
    ws.getColumn(12).width = 22; // Notes

    // Row 1 — Title
    ws.getRow(1).height = 28;
    ws.mergeCells('A1:F1');
    ws.mergeCells('G1:L1');
    const r1a = ws.getCell('A1');
    r1a.value = 'UVERAA  ·  PICKING SHEET';
    r1a.font = hfont(true, 14);
    r1a.fill = fill(C.BRAND);
    r1a.alignment = align('left', 'middle');

    const r1g = ws.getCell('G1');
    r1g.value = input.uvOrderId;
    r1g.font = hfont(true, 12);
    r1g.fill = fill(C.BRAND);
    r1g.alignment = align('right', 'middle');
    ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'].forEach((col) => {
        ws.getCell(`${col}1`).fill = fill(C.BRAND);
    });

    // Row 2 — Info
    ws.getRow(2).height = 20;
    ws.mergeCells('A2:B2');
    ws.mergeCells('C2:D2');
    ws.mergeCells('E2:F2');
    ws.mergeCells('G2:H2');
    ws.mergeCells('I2:J2');
    ws.mergeCells('K2:L2');

    const infoCells: [string, string][] = [
        ['A2', `Patient Name:  ${input.customerName}`],
        ['C2', `Patient ID:  ${input.uvPatientId}`],
        ['E2', `Kit Month:  ${input.planMonth}`],
        ['G2', `Dispatch Date:  ${fmtDate(input.dispatchDate)}`],
        ['I2', 'Operator:  _______________'],
        ['K2', ''],
    ];
    infoCells.forEach(([addr, val]) => {
        const c = ws.getCell(addr);
        c.value = val;
        c.font = dfont(false, 9);
        c.fill = fill('F1F5F9');
        c.alignment = align('left', 'middle');
    });

    // Row 3 — Warning
    ws.getRow(3).height = 14;
    ws.mergeCells('A3:L3');
    const r3 = ws.getCell('A3');
    r3.value =
        '⚠  Color badges pending Walpar physical confirmation — always cross-check SKU ID before picking';
    r3.font = { ...dfont(false, 8, C.WARNING_FG) };
    r3.fill = fill(C.WARNING_BG);
    r3.alignment = align('left', 'middle');

    // Row 4 — Column headers
    ws.getRow(4).height = 18;
    const headers = [
        '#',
        'SKU ID',
        'User Display Name',
        'Color Badge',
        'Form',
        'Frequency',
        'Units /\nActive Day',
        'Active\nDays',
        'Total\nUnits',
        'Timing Slot(s)',
        'Duration\nAlert',
        'Notes',
    ];
    headers.forEach((h, i) => {
        const c = ws.getCell(4, i + 1);
        c.value = h;
        c.font = hfont(true, 9);
        c.fill = fill(C.HEADER);
        c.alignment = align('center', 'middle', true);
        c.border = border();
    });

    // Rows 5+ — Data
    rows.forEach((row, idx) => {
        const r = 5 + idx;
        ws.getRow(r).height = 16;
        const rowBg = idx % 2 === 0 ? 'FFFFFF' : C.ALT_ROW;

        const values = [
            row.num,
            row.skuCode,
            row.userDisplayName,
            row.colorBadge,
            row.form,
            FREQ_CODE_LABEL[row.freqCode],
            row.dailyUnits,
            row.activeDays,
            row.totalUnits,
            row.timingSlot,
            row.durationAlert,
            row.notes || null,
        ];

        values.forEach((val, ci) => {
            const c = ws.getCell(r, ci + 1);
            c.value = val;
            c.font = dfont(false, 9);
            c.fill = fill(rowBg);
            c.alignment = align(ci < 2 || ci >= 9 ? 'left' : 'center', 'middle');
            c.border = border();
        });
    });

    // Total row
    const totalRow = 5 + rows.length;
    ws.getRow(totalRow).height = 16;
    ws.mergeCells(`A${totalRow}:H${totalRow}`);
    ws.mergeCells(`J${totalRow}:L${totalRow}`);

    const tr = ws.getCell(`A${totalRow}`);
    tr.value = `TOTAL SKUs: ${totalSkus}   |   Grand Total Units for ${kitDays}-Day Kit`;
    tr.font = dfont(true, 9);
    tr.fill = fill(C.TOTAL_BG);
    tr.alignment = align('left', 'middle');
    tr.border = border();

    const trTotal = ws.getCell(`I${totalRow}`);
    trTotal.value = grandTotal;
    trTotal.font = dfont(true, 10);
    trTotal.fill = fill(C.TOTAL_BG);
    trTotal.alignment = align('center', 'middle');
    trTotal.border = border();

    // Fill merged totals cols B-H
    ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L'].forEach((col) => {
        const c = ws.getCell(`${col}${totalRow}`);
        c.fill = fill(C.TOTAL_BG);
        c.border = border();
    });

    // Empty row
    ws.getRow(totalRow + 1).height = 8;

    // Signature row
    const sigRow = totalRow + 2;
    ws.getRow(sigRow).height = 20;
    ws.mergeCells(`A${sigRow}:F${sigRow}`);
    ws.mergeCells(`G${sigRow}:L${sigRow}`);

    const sig1 = ws.getCell(`A${sigRow}`);
    sig1.value = 'Picked by (Operator Signature): ______________________________';
    sig1.font = dfont(false, 9);
    sig1.fill = fill('F8FAFC');
    sig1.alignment = align('left', 'middle');
    sig1.border = border();

    const sig2 = ws.getCell(`G${sigRow}`);
    sig2.value = 'Verified by (Supervisor Signature): ______________________________';
    sig2.font = dfont(false, 9);
    sig2.fill = fill('F8FAFC');
    sig2.alignment = align('left', 'middle');
    sig2.border = border();

    ['B', 'C', 'D', 'E', 'F'].forEach((col) => {
        const c = ws.getCell(`${col}${sigRow}`);
        c.fill = fill('F8FAFC');
        c.border = border();
    });
    ['H', 'I', 'J', 'K', 'L'].forEach((col) => {
        const c = ws.getCell(`${col}${sigRow}`);
        c.fill = fill('F8FAFC');
        c.border = border();
    });

    ws.views = [{ state: 'normal', showGridLines: false }];

    return wb.xlsx.writeBuffer();
}

// ── Packing Sheet Workbook ─────────────────────────────────────────────────────

export async function buildPackingWorkbook(input: PickPackInput): Promise<ExcelJS.Buffer> {
    const master = getSkuMaster();
    const allItems = [...input.mandatory, ...input.optional];
    const pickLines = stackItemsToPickLines(input.mandatory, input.optional);
    const kitDays = input.kitDays ?? KIT_DAYS;

    // Build per-supplement column definitions
    interface PackCol {
        skuCode: string;
        shortName: string;   // e.g. "Ashwagandha"
        supportLabel: string; // e.g. "Stress Support"
        formAbbrev: string;
        freqCode: FrequencyCode;
        freqShort: string;
        slot: ExtSlot;
        schedule: (0 | 1)[];
        activeDays: number;
        hasAlert: boolean;
    }

    const cols: PackCol[] = [];

    for (const line of pickLines) {
        const sku = master[line.skuCode] as SkuEntry | undefined;
        const rawItem = allItems.find(
            (i) =>
                String(i.skuCode ?? '') === line.skuCode ||
                String(i.name ?? '').toLowerCase().includes(line.supplement.toLowerCase().slice(0, 8)),
        );

        const freqCode = inferFrequency(rawItem ?? {}, line.dailyUnits, line.protocolDays);
        const extSlot = getExtSlot(line.skuCode, line.timingSlot);
        const schedule = buildDaySchedule(freqCode, line.protocolDays, kitDays);

        const shortName = sku?.displayName ?? line.supplement;
        const supportLabel = sku?.subText ?? rawItem?.category ?? '';
        const fa = formAbbr(line.form);

        if (freqCode === 'TWICE_DAILY') {
            // Add two columns: breakfast + dinner
            cols.push({
                skuCode: line.skuCode,
                shortName,
                supportLabel,
                formAbbrev: fa,
                freqCode,
                freqShort: FREQ_SHORT[freqCode],
                slot: 'WITH_BREAKFAST',
                schedule,
                activeDays: line.protocolDays,
                hasAlert: false,
            });
            cols.push({
                skuCode: line.skuCode,
                shortName,
                supportLabel,
                formAbbrev: fa,
                freqCode,
                freqShort: FREQ_SHORT[freqCode],
                slot: 'WITH_DINNER',
                schedule,
                activeDays: line.protocolDays,
                hasAlert: false,
            });
        } else {
            cols.push({
                skuCode: line.skuCode,
                shortName,
                supportLabel,
                formAbbrev: fa,
                freqCode,
                freqShort: FREQ_SHORT[freqCode],
                slot: extSlot,
                schedule,
                activeDays: line.protocolDays,
                hasAlert: false,
            });
        }
    }

    // Sort cols by slot order
    const slotIdx = (s: ExtSlot) => {
        const i = PACKING_SLOT_ORDER.indexOf(s);
        return i >= 0 ? i : PACKING_SLOT_ORDER.length;
    };
    cols.sort((a, b) => slotIdx(a.slot) - slotIdx(b.slot));

    // Total columns: 1 (DAY) + cols.length + 1 (TOTAL)
    const numCols = 1 + cols.length + 1;
    const totalColIdx = numCols; // 1-indexed
    const lastColLetter = colLetter(totalColIdx);

    // ── Build workbook ──────────────────────────────────────────────────────────
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Packing Sheet');

    // Set column widths
    ws.getColumn(1).width = 7; // DAY
    for (let ci = 0; ci < cols.length; ci++) {
        ws.getColumn(2 + ci).width = 10;
    }
    ws.getColumn(totalColIdx).width = 8; // TOTAL

    // Row 1 — Title (merged full width)
    ws.getRow(1).height = 22;
    ws.mergeCells(`A1:${lastColLetter}1`);
    const t1 = ws.getCell('A1');
    t1.value = `UVERAA  ·  PACKING SHEET — ${kitDays}-DAY KIT  ·  ${input.uvOrderId}`;
    t1.font = hfont(true, 12);
    t1.fill = fill(C.BRAND);
    t1.alignment = align('center', 'middle');
    for (let ci = 1; ci <= numCols; ci++) {
        ws.getCell(1, ci).fill = fill(C.BRAND);
    }

    // Row 2 — Info (merged full width)
    ws.getRow(2).height = 16;
    ws.mergeCells(`A2:${lastColLetter}2`);
    const t2 = ws.getCell('A2');
    t2.value = `Patient: ${input.customerName}   |   ID: ${input.uvPatientId}   |   Kit: ${input.planMonth}   |   Dispatch: ${fmtDate(input.dispatchDate)}   |   Operator: _______________`;
    t2.font = dfont(false, 9);
    t2.fill = fill('F1F5F9');
    t2.alignment = align('left', 'middle');
    for (let ci = 1; ci <= numCols; ci++) {
        ws.getCell(2, ci).fill = fill('F1F5F9');
    }

    // Row 3 — Slot group headers
    ws.getRow(3).height = 18;

    // DAY header
    const dayCell3 = ws.getCell(3, 1);
    dayCell3.value = 'DAY';
    dayCell3.font = hfont(true, 9);
    dayCell3.fill = fill(C.PACK_SLOT_BG);
    dayCell3.alignment = align('center', 'middle');
    dayCell3.border = border();

    // TOTAL header
    const totCell3 = ws.getCell(3, totalColIdx);
    totCell3.value = 'TOTAL INNER SACHET';
    totCell3.font = hfont(true, 8);
    totCell3.fill = fill(C.PACK_SLOT_BG);
    totCell3.alignment = align('center', 'middle', true);
    totCell3.border = border();

    // Group cols by slot and merge headers
    const slotGroups = groupBySlot(cols);
    for (const { slot, startColIdx, endColIdx } of slotGroups) {
        const label = SLOT_LABEL_PACK[slot];
        const startAddr = colLetter(startColIdx);
        const endAddr = colLetter(endColIdx);

        if (startColIdx !== endColIdx) {
            ws.mergeCells(`${startAddr}3:${endAddr}3`);
        }

        const c = ws.getCell(3, startColIdx);
        c.value = label;
        c.font = hfont(true, 9);
        c.fill = fill(C.PACK_SLOT_BG);
        c.alignment = align('center', 'middle');
        c.border = border();

        // Fill merged cells
        for (let ci = startColIdx; ci <= endColIdx; ci++) {
            const fc = ws.getCell(3, ci);
            fc.fill = fill(C.PACK_SLOT_BG);
            if (ci !== startColIdx) fc.border = border();
        }
    }

    // Row 4 — Supplement sub-headers
    ws.getRow(4).height = 55;

    ws.getCell(4, 1).value = null;
    ws.getCell(4, 1).fill = fill(C.PACK_SUB_BG);
    ws.getCell(4, 1).border = border();

    ws.getCell(4, totalColIdx).value = null;
    ws.getCell(4, totalColIdx).fill = fill(C.PACK_SUB_BG);
    ws.getCell(4, totalColIdx).border = border();

    cols.forEach((col, ci) => {
        const cellIdx = 2 + ci;
        const c = ws.getCell(4, cellIdx);
        c.value = `${col.shortName}\n${col.supportLabel}\n${col.formAbbrev}  |  ${col.freqShort}`;
        c.font = hfont(false, 8);
        c.fill = fill(C.PACK_SUB_BG);
        c.alignment = align('center', 'middle', true);
        c.border = border();
    });

    // Rows 5 to 4+kitDays — Day data
    for (let d = 0; d < kitDays; d++) {
        const r = 5 + d;
        ws.getRow(r).height = 14;
        const rowBg = d % 2 === 0 ? 'FFFFFF' : C.ALT_ROW;

        // DAY label
        const dayC = ws.getCell(r, 1);
        dayC.value = `Day ${String(d + 1).padStart(2, '0')}`;
        dayC.font = dfont(true, 8);
        dayC.fill = fill(rowBg);
        dayC.alignment = align('center', 'middle');
        dayC.border = border();

        // Supplement values
        // Track active slots for TOTAL INNER SACHET
        const activeSlots = new Set<ExtSlot>();
        cols.forEach((col, ci) => {
            const val = col.schedule[d];
            const c = ws.getCell(r, 2 + ci);
            c.value = val;
            c.font = val === 1
                ? dfont(true, 9, C.ONE_FG)
                : dfont(false, 9, C.ZERO_FG);
            c.fill = fill(val === 1 ? rowBg : rowBg);
            c.alignment = align('center', 'middle');
            c.border = border();
            if (val === 1) activeSlots.add(col.slot);
        });

        // TOTAL INNER SACHET
        const sachetCount = activeSlots.size;
        const tC = ws.getCell(r, totalColIdx);
        tC.value = sachetCount;
        tC.font = dfont(true, 9);
        tC.fill = fill(rowBg);
        tC.alignment = align('center', 'middle');
        tC.border = border();
    }

    // TOTAL row
    const totalDataRow = 5 + kitDays;
    ws.getRow(totalDataRow).height = 15;

    const totLabel = ws.getCell(totalDataRow, 1);
    totLabel.value = 'TOTAL';
    totLabel.font = dfont(true, 9);
    totLabel.fill = fill(C.TOTAL_BG);
    totLabel.alignment = align('center', 'middle');
    totLabel.border = border();

    let grandTotalUnits = 0;
    cols.forEach((col, ci) => {
        const colSum = col.schedule.reduce<number>((s, v) => s + v, 0);
        grandTotalUnits += colSum;
        const c = ws.getCell(totalDataRow, 2 + ci);
        c.value = colSum;
        c.font = dfont(true, 9);
        c.fill = fill(C.TOTAL_BG);
        c.alignment = align('center', 'middle');
        c.border = border();
    });

    const totGrand = ws.getCell(totalDataRow, totalColIdx);
    totGrand.value = grandTotalUnits;
    totGrand.font = dfont(true, 9);
    totGrand.fill = fill(C.TOTAL_BG);
    totGrand.alignment = align('center', 'middle');
    totGrand.border = border();

    // Empty row
    ws.getRow(totalDataRow + 1).height = 8;

    // Sign-off section header
    const signOffHeaderRow = totalDataRow + 2;
    ws.getRow(signOffHeaderRow).height = 16;
    ws.mergeCells(`A${signOffHeaderRow}:${lastColLetter}${signOffHeaderRow}`);
    const soh = ws.getCell(`A${signOffHeaderRow}`);
    soh.value = `${kitDays}-DAY PACKING SIGN-OFF  —  Tick each day after filling that day's sachet`;
    soh.font = hfont(true, 9);
    soh.fill = fill(C.BRAND);
    soh.alignment = align('left', 'middle');
    for (let ci = 1; ci <= numCols; ci++) {
        ws.getCell(signOffHeaderRow, ci).fill = fill(C.BRAND);
    }

    // Day checkboxes — row 1 (days 1..half)
    const checkRow1 = signOffHeaderRow + 1;
    const checkRow2 = signOffHeaderRow + 2;
    const half = Math.ceil(kitDays / 2);
    ws.getRow(checkRow1).height = 16;
    ws.getRow(checkRow2).height = 16;

    for (let d = 1; d <= half; d++) {
        const ci = d;
        if (ci > numCols) break;
        const c = ws.getCell(checkRow1, ci);
        c.value = `Day ${String(d).padStart(2, '0')}  ☐`;
        c.font = dfont(false, 8);
        c.fill = fill('F8FAFC');
        c.alignment = align('center', 'middle');
        c.border = border('hair');
    }

    for (let d = half + 1; d <= kitDays; d++) {
        const ci = d - half;
        if (ci > numCols) break;
        const c = ws.getCell(checkRow2, ci);
        c.value = `Day ${String(d).padStart(2, '0')}  ☐`;
        c.font = dfont(false, 8);
        c.fill = fill('F8FAFC');
        c.alignment = align('center', 'middle');
        c.border = border('hair');
    }

    // Signature row
    const sigRow = checkRow2 + 2;
    ws.getRow(sigRow).height = 20;
    const midCol = Math.ceil(numCols / 2);
    const midAddr = colLetter(midCol);
    ws.mergeCells(`A${sigRow}:${midAddr}${sigRow}`);
    ws.mergeCells(`${colLetter(midCol + 1)}${sigRow}:${lastColLetter}${sigRow}`);

    const ps1 = ws.getCell(`A${sigRow}`);
    ps1.value = 'Packed by (Operator Signature): ______________________________';
    ps1.font = dfont(false, 9);
    ps1.fill = fill('F8FAFC');
    ps1.alignment = align('left', 'middle');
    ps1.border = border();

    const ps2 = ws.getCell(`${colLetter(midCol + 1)}${sigRow}`);
    ps2.value = 'Verified by (Supervisor Signature): ______________________________';
    ps2.font = dfont(false, 9);
    ps2.fill = fill('F8FAFC');
    ps2.alignment = align('left', 'middle');
    ps2.border = border();

    // Fill all merged bg cells
    for (let ci = 2; ci <= midCol; ci++) {
        ws.getCell(sigRow, ci).fill = fill('F8FAFC');
        ws.getCell(sigRow, ci).border = border();
    }
    for (let ci = midCol + 2; ci <= numCols; ci++) {
        ws.getCell(sigRow, ci).fill = fill('F8FAFC');
        ws.getCell(sigRow, ci).border = border();
    }

    ws.views = [{ state: 'normal', showGridLines: false }];

    return wb.xlsx.writeBuffer();
}

// ── Utilities ──────────────────────────────────────────────────────────────────

function colLetter(n: number): string {
    // n is 1-indexed
    let result = '';
    while (n > 0) {
        const rem = (n - 1) % 26;
        result = String.fromCharCode(65 + rem) + result;
        n = Math.floor((n - 1) / 26);
    }
    return result;
}

function groupBySlot(
    cols: { slot: ExtSlot; skuCode: string }[],
): { slot: ExtSlot; startColIdx: number; endColIdx: number }[] {
    const groups: { slot: ExtSlot; startColIdx: number; endColIdx: number }[] = [];
    let i = 0;
    while (i < cols.length) {
        const slot = cols[i].slot;
        const start = i + 2; // +2 because col 1 = DAY, cols start at index 2
        let j = i;
        while (j < cols.length && cols[j].slot === slot) j++;
        const end = j + 2 - 1;
        groups.push({ slot, startColIdx: start, endColIdx: end });
        i = j;
    }
    return groups;
}


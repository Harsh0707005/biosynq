import { NextRequest, NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { getAdminSession } from '@/lib/auth/adminSession';
import { ensureWhatsAppConversation } from '@/lib/whatsapp/ensureWhatsAppConversation';

function cellDisplayText(cell: ExcelJS.Cell): string {
    const t = cell.text?.trim();
    if (t) return t;
    const v = cell.value;
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') {
        return Number.isInteger(v) ? String(v) : String(Math.round(v));
    }
    if (typeof v === 'object' && v !== null && 'richText' in v) {
        const rt = (v as { richText?: Array<{ text: string }> }).richText;
        if (Array.isArray(rt)) return rt.map((x) => x.text).join('').trim();
    }
    return String(v).trim();
}

export async function POST(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const form = await req.formData();
    const file = form.get('file');
    if (!file || !(file instanceof Blob)) {
        return NextResponse.json({ error: 'Missing file' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    if (buf.length > 5 * 1024 * 1024) {
        return NextResponse.json({ error: 'File too large (max 5MB)' }, { status: 400 });
    }

    const workbook = new ExcelJS.Workbook();
    try {
        // exceljs typings target an older `Buffer` definition than Node's branded Buffer<>
        await workbook.xlsx.load(buf as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
    } catch {
        return NextResponse.json({ error: 'Could not read Excel file' }, { status: 400 });
    }

    const sheet = workbook.worksheets[0];
    if (!sheet) {
        return NextResponse.json({ error: 'Workbook has no sheets' }, { status: 400 });
    }

    let nameCol = 1;
    let phoneCol = 2;
    const headerRow = sheet.getRow(1);
    const h1 = cellDisplayText(headerRow.getCell(1)).toLowerCase();
    const h2 = cellDisplayText(headerRow.getCell(2)).toLowerCase();
    const hasHeader = h1.includes('name') || h2.includes('phone');
    if (hasHeader) {
        const maxScan = Math.min(10, sheet.columnCount || 10);
        for (let c = 1; c <= maxScan; c++) {
            const h = cellDisplayText(headerRow.getCell(c)).toLowerCase();
            if (h.includes('name')) nameCol = c;
            if (h.includes('phone')) phoneCol = c;
        }
    }

    const startDataRow = hasHeader ? 2 : 1;
    const lastRow = sheet.lastRow?.number ?? 0;

    const rows: Array<{ name: string; phone: string; sheetRow: number }> = [];
    for (let rowNumber = startDataRow; rowNumber <= lastRow; rowNumber++) {
        const row = sheet.getRow(rowNumber);
        const name = cellDisplayText(row.getCell(nameCol));
        const phone = cellDisplayText(row.getCell(phoneCol));
        if (!phone && !name) continue;
        rows.push({ name, phone, sheetRow: rowNumber });
    }

    if (rows.length > 500) {
        return NextResponse.json({ error: 'Too many rows (max 500)' }, { status: 400 });
    }

    const results: Array<{
        rowNumber: number;
        phone?: string;
        conversationId?: string;
        waPhoneNumber?: string;
        status: 'created' | 'existing' | 'skipped' | 'error';
        error?: string;
    }> = [];

    for (const row of rows) {
        if (!row.phone) {
            results.push({ rowNumber: row.sheetRow, status: 'skipped', error: 'Missing phone' });
            continue;
        }

        const outcome = await ensureWhatsAppConversation(row.phone, row.name || undefined);
        if (!outcome.ok) {
            results.push({ rowNumber: row.sheetRow, status: 'error', error: outcome.error });
            continue;
        }

        results.push({
            rowNumber: row.sheetRow,
            phone: outcome.waPhoneNumber,
            conversationId: outcome.conversationId,
            waPhoneNumber: outcome.waPhoneNumber,
            status: outcome.existed ? 'existing' : 'created',
        });
    }

    const summary = {
        total: results.length,
        created: results.filter((r) => r.status === 'created').length,
        existing: results.filter((r) => r.status === 'existing').length,
        skipped: results.filter((r) => r.status === 'skipped').length,
        errors: results.filter((r) => r.status === 'error').length,
    };

    return NextResponse.json({ results, summary });
}

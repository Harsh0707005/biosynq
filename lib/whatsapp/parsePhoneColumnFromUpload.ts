import ExcelJS from 'exceljs';
import { normalizePhoneForWhatsApp } from '@/lib/whatsapp/phoneNormalize';

const PHONE_HEADER = 'Phone';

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

function parseCsvLine(line: string): string[] {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
            inQuotes = !inQuotes;
            continue;
        }
        if (!inQuotes && ch === ',') {
            out.push(cur.trim());
            cur = '';
            continue;
        }
        cur += ch;
    }
    out.push(cur.trim());
    return out;
}

/** UTF-8 BOM, UTF-16 LE / BE BOM (common for Excel “CSV UTF-8” / Windows exports). */
function decodeBufferAsCsvText(buf: Buffer): string {
    if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
        return buf.subarray(3).toString('utf8');
    }
    if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
        return buf.subarray(2).toString('utf16le');
    }
    if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
        const be = buf.subarray(2);
        const parts: string[] = [];
        for (let i = 0; i + 1 < be.length; i += 2) {
            parts.push(String.fromCharCode((be[i]! << 8) | be[i + 1]!));
        }
        return parts.join('');
    }
    let text = buf.toString('utf8');
    if (text.charCodeAt(0) === 0xfeff) {
        text = text.slice(1);
    }
    return text;
}

function parseCsvPhones(buf: Buffer): { raw: string[]; error?: string } {
    const text = decodeBufferAsCsvText(buf);
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (!lines.length) {
        return { raw: [], error: 'CSV file is empty' };
    }
    const headers = parseCsvLine(lines[0]);
    const phoneIdx = headers.findIndex((h) => h === PHONE_HEADER);
    if (phoneIdx < 0) {
        return {
            raw: [],
            error: `No column named "${PHONE_HEADER}". The first row must include a column with that exact name.`,
        };
    }
    const raw: string[] = [];
    for (let i = 1; i < lines.length; i++) {
        const cells = parseCsvLine(lines[i]);
        const cell = cells[phoneIdx] ?? '';
        if (cell.trim()) raw.push(cell);
    }
    return { raw };
}

async function parseXlsxPhones(buf: Buffer): Promise<{ raw: string[]; error?: string }> {
    const workbook = new ExcelJS.Workbook();
    try {
        await workbook.xlsx.load(buf as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
    } catch {
        return { raw: [], error: 'Could not read Excel file (.xlsx)' };
    }
    const sheet = workbook.worksheets[0];
    if (!sheet) {
        return { raw: [], error: 'Workbook has no sheets' };
    }
    const headerRow = sheet.getRow(1);
    let phoneCol = -1;
    const maxCol = Math.min(Math.max(sheet.columnCount || 0, headerRow.cellCount || 0, 1), 256);
    for (let c = 1; c <= maxCol; c++) {
        if (cellDisplayText(headerRow.getCell(c)) === PHONE_HEADER) {
            phoneCol = c;
            break;
        }
    }
    if (phoneCol < 0) {
        return {
            raw: [],
            error: `No column named "${PHONE_HEADER}". The first row must include a column with that exact name.`,
        };
    }
    const raw: string[] = [];
    const lastRow = sheet.lastRow?.number ?? 0;
    for (let rowNumber = 2; rowNumber <= lastRow; rowNumber++) {
        const v = cellDisplayText(sheet.getRow(rowNumber).getCell(phoneCol));
        if (v.trim()) raw.push(v);
    }
    return { raw };
}

export type ParsePhoneUploadResult = {
    phones: string[];
    invalidRows: number;
    error?: string;
};

const MAX_RAW_ROWS = 2500;

/** Office Open XML (.xlsx) is a ZIP archive — detect when extension/MIME is wrong. */
function isZipOoxmlDocument(buf: Buffer): boolean {
    return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07) && (buf[3] === 0x04 || buf[3] === 0x06 || buf[3] === 0x08);
}

/**
 * Choose CSV vs Excel parser from filename, MIME type, and bytes (handles missing/wrong extensions and Windows MIME quirks).
 */
function detectUploadKind(buf: Buffer, filename: string, mimeType?: string): 'csv' | 'xlsx' | null {
    const lower = (filename || '').toLowerCase();
    const m = (mimeType || '').toLowerCase();

    if (lower.endsWith('.csv') || m === 'text/csv' || m === 'application/csv') return 'csv';
    if (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) return 'xlsx';
    if (m.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')) return 'xlsx';

    if (m === 'application/vnd.ms-excel') {
        return isZipOoxmlDocument(buf) ? 'xlsx' : 'csv';
    }

    if (isZipOoxmlDocument(buf)) return 'xlsx';
    if (lower.endsWith('.xls')) return null;

    const sampleLen = Math.min(2048, buf.length);
    const sample = buf.subarray(0, sampleLen);
    let nonText = 0;
    for (let i = 0; i < sample.length; i++) {
        const b = sample[i];
        if (b === undefined) continue;
        if (b === 9 || b === 10 || b === 13) continue;
        if (b < 32 && b !== 9) nonText++;
    }
    if (sampleLen > 0 && nonText / sampleLen < 0.03) return 'csv';
    return null;
}

/**
 * Reads CSV or Excel (.xlsx); uses only the column whose header is exactly "Phone" (first sheet / first CSV row).
 */
export async function parsePhoneColumnFromUpload(
    buf: Buffer,
    filename: string,
    opts?: { mimeType?: string }
): Promise<ParsePhoneUploadResult> {
    const kind = detectUploadKind(buf, filename, opts?.mimeType);
    let raw: string[] = [];
    let err: string | undefined;

    if (kind === 'csv') {
        const r = parseCsvPhones(buf);
        raw = r.raw;
        err = r.error;
    } else if (kind === 'xlsx') {
        const r = await parseXlsxPhones(buf);
        raw = r.raw;
        err = r.error;
    } else {
        const lower = (filename || '').toLowerCase();
        const hint =
            lower.endsWith('.xls') && !isZipOoxmlDocument(buf)
                ? ' Legacy .xls is not supported — save as .xlsx or .csv in Excel.'
                : ' Use a .csv file or an Excel workbook saved as .xlsx.';
        return {
            phones: [],
            invalidRows: 0,
            error: `Unsupported file type.${hint}`,
        };
    }

    if (err) {
        return { phones: [], invalidRows: 0, error: err };
    }

    if (raw.length > MAX_RAW_ROWS) {
        return {
            phones: [],
            invalidRows: 0,
            error: `Too many rows (max ${MAX_RAW_ROWS}).`,
        };
    }

    const seen = new Set<string>();
    const phones: string[] = [];
    let invalidRows = 0;
    for (const cell of raw) {
        const n = normalizePhoneForWhatsApp(cell);
        if (!n) {
            invalidRows++;
            continue;
        }
        if (seen.has(n)) continue;
        seen.add(n);
        phones.push(n);
    }

    return { phones, invalidRows };
}

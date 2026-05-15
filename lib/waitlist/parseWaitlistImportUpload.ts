import ExcelJS from 'exceljs';
import { RESONANCE_OPTION_VALUES } from '@/lib/waitlist-resonance';

const HEADERS = ['Name', 'Gender', 'Age', 'Phone', 'Email'] as const;
type HeaderKey = (typeof HEADERS)[number];

/** Stored resonance for every bulk-imported row (file does not supply resonance). */
const BULK_IMPORT_RESONANCE: string[] = [RESONANCE_OPTION_VALUES[5]];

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

function isZipOoxmlDocument(buf: Buffer): boolean {
    return (
        buf.length >= 4 &&
        buf[0] === 0x50 &&
        buf[1] === 0x4b &&
        (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07) &&
        (buf[3] === 0x04 || buf[3] === 0x06 || buf[3] === 0x08)
    );
}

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

function normalizeGender(raw: string): string | null {
    const g = raw.trim().toLowerCase();
    if (g === 'male' || g === 'm') return 'male';
    if (g === 'female' || g === 'f') return 'female';
    if (g === 'other' || g === 'o' || g === 'non-binary' || g === 'nonbinary') return 'other';
    return null;
}

function normalizePhoneDigits(raw: string): string | null {
    const d = raw.replace(/\D/g, '');
    if (d.length < 10) return null;
    return d;
}

export type ParsedWaitlistRow = {
    sheetRow: number;
    name: string;
    gender: string | null;
    age: number | null;
    phoneNumber: string;
    email: string | null;
    resonance: string[];
};

export type WaitlistImportParseRow =
    | { kind: 'ok'; data: ParsedWaitlistRow }
    | { kind: 'skip'; sheetRow: number; reason: string }
    | { kind: 'error'; sheetRow: number; reason: string };

export type ParseWaitlistFileResult =
    | { rows: WaitlistImportParseRow[]; error?: undefined }
    | { rows: []; error: string };

function headerIndices(headers: string[]): Record<HeaderKey, number> | null {
    const idx: Partial<Record<HeaderKey, number>> = {};
    for (const h of HEADERS) {
        const i = headers.findIndex((cell) => cell === h);
        if (i < 0) return null;
        idx[h] = i;
    }
    return idx as Record<HeaderKey, number>;
}

function rowFromCells(
    cells: string[],
    indices: Record<HeaderKey, number>,
    sheetRow: number
): { ok: ParsedWaitlistRow } | { error: string } {
    const name = (cells[indices.Name] ?? '').trim();
    const genderRaw = (cells[indices.Gender] ?? '').trim();
    const ageRaw = (cells[indices.Age] ?? '').trim();
    const phoneRaw = (cells[indices.Phone] ?? '').trim();
    const emailRaw = (cells[indices.Email] ?? '').trim();

    if (!name) return { error: 'Name is empty' };

    let gender: string | null = null;
    if (genderRaw) {
        const g = normalizeGender(genderRaw);
        if (!g) return { error: `Invalid gender "${genderRaw}" (use male, female, or other)` };
        gender = g;
    }

    let age: number | null = null;
    if (ageRaw) {
        const n = parseInt(ageRaw, 10);
        if (!Number.isFinite(n) || n < 1 || n > 150) return { error: `Invalid age "${ageRaw}"` };
        age = n;
    }
    const phoneNumber = normalizePhoneDigits(phoneRaw);
    if (!phoneNumber) return { error: `Invalid phone "${phoneRaw}"` };

    let email: string | null = null;
    if (emailRaw) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(emailRaw)) return { error: `Invalid email "${emailRaw}"` };
        email = emailRaw.toLowerCase();
    }

    return {
        ok: {
            sheetRow,
            name,
            gender,
            age,
            phoneNumber,
            email,
            resonance: [...BULK_IMPORT_RESONANCE],
        },
    };
}

const MAX_ROWS = 500;

export async function parseWaitlistImportFromUpload(
    buf: Buffer,
    filename: string,
    opts?: { mimeType?: string }
): Promise<ParseWaitlistFileResult> {
    const kind = detectUploadKind(buf, filename, opts?.mimeType);
    if (!kind) {
        const lower = (filename || '').toLowerCase();
        const hint =
            lower.endsWith('.xls') && !isZipOoxmlDocument(buf)
                ? ' Legacy .xls is not supported — save as .xlsx or .csv.'
                : ' Use a .csv file or an Excel workbook saved as .xlsx.';
        return { rows: [], error: `Unsupported file type.${hint}` };
    }

    let lines: string[][] = [];

    if (kind === 'csv') {
        const text = decodeBufferAsCsvText(buf);
        const rawLines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (!rawLines.length) return { rows: [], error: 'CSV file is empty' };
        lines = rawLines.map((ln) => parseCsvLine(ln));
    } else {
        const workbook = new ExcelJS.Workbook();
        try {
            await workbook.xlsx.load(buf as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
        } catch {
            return { rows: [], error: 'Could not read Excel file (.xlsx)' };
        }
        const sheet = workbook.worksheets[0];
        if (!sheet) return { rows: [], error: 'Workbook has no sheets' };
        const lastRow = sheet.lastRow?.number ?? 0;
        const maxCol = Math.min(Math.max(sheet.columnCount || 0, sheet.getRow(1).cellCount || 0, 1), 64);
        for (let rowNumber = 1; rowNumber <= lastRow; rowNumber++) {
            const row = sheet.getRow(rowNumber);
            const cells: string[] = [];
            for (let c = 1; c <= maxCol; c++) {
                cells.push(cellDisplayText(row.getCell(c)));
            }
            if (cells.some((x) => x.trim())) lines.push(cells);
        }
    }

    if (!lines.length) return { rows: [], error: 'File is empty' };

    const headers = lines[0];
    const indices = headerIndices(headers);
    if (!indices) {
        return {
            rows: [],
            error: `Missing required columns. First row must include exactly these headers (names are case-sensitive): ${HEADERS.join(', ')}.`,
        };
    }

    const dataLines = lines.slice(1);
    if (dataLines.length > MAX_ROWS) {
        return { rows: [], error: `Too many data rows (max ${MAX_ROWS}).` };
    }

    const rows: WaitlistImportParseRow[] = [];
    for (let i = 0; i < dataLines.length; i++) {
        const cells = dataLines[i];
        const sheetRow = i + 2;
        if (!cells.some((c) => c.trim())) {
            rows.push({ kind: 'skip', sheetRow, reason: 'Empty row' });
            continue;
        }
        const r = rowFromCells(cells, indices, sheetRow);
        if ('error' in r) {
            rows.push({ kind: 'error', sheetRow, reason: r.error });
            continue;
        }
        rows.push({ kind: 'ok', data: r.ok });
    }

    if (!rows.some((x) => x.kind === 'ok')) {
        const issues = rows
            .filter((x): x is Extract<WaitlistImportParseRow, { kind: 'error' | 'skip' }> =>
                x.kind === 'error' || x.kind === 'skip'
            )
            .slice(0, 5)
            .map((x) => (x.kind === 'skip' ? `Row ${x.sheetRow}: ${x.reason}` : `Row ${x.sheetRow}: ${x.reason}`));
        const detail =
            issues.length > 0
                ? ` ${issues.join(' ')}`
                : ' Each data row needs at least Name and Phone (10+ digits). Gender and Age are optional.';
        return { rows: [], error: `No valid data rows found below the header.${detail}` };
    }

    return { rows };
}

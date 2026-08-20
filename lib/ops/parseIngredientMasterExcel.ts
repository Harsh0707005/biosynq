import ExcelJS from 'exceljs';
import type { IngredientMasterEntry } from './ingredientMasterTypes';

function cellText(cell: ExcelJS.Cell): string {
    const t = cell.text?.trim();
    if (t) return t;
    const v = cell.value;
    if (v === null || v === undefined) return '';
    if (typeof v === 'string') return v.trim();
    if (typeof v === 'number') return String(v);
    if (typeof v === 'object' && 'richText' in v && Array.isArray(v.richText)) {
        return v.richText.map((r) => r.text).join('').trim();
    }
    if (typeof v === 'object' && 'result' in v) {
        return String(v.result ?? '').trim();
    }
    return String(v).trim();
}

function headerIndexMap(row: ExcelJS.Row): Map<string, number> {
    const map = new Map<string, number>();
    row.eachCell((cell, col) => {
        const key = cellText(cell).toLowerCase().replace(/\s+/g, ' ');
        if (key) map.set(key, col);
    });
    return map;
}

function col(headers: Map<string, number>, ...names: string[]): number | undefined {
    for (const name of names) {
        const idx = headers.get(name.toLowerCase());
        if (idx != null) return idx;
    }
    return undefined;
}

/**
 * Parse ingredient master rows from worksheets with the standard header row.
 */
export async function parseIngredientMasterWorkbook(
    input: string | Buffer | ArrayBuffer,
): Promise<Record<string, IngredientMasterEntry>> {
    const wb = new ExcelJS.Workbook();
    if (typeof input === 'string') {
        await wb.xlsx.readFile(input);
    } else {
        const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
        await wb.xlsx.load(buf as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
    }

    const master: Record<string, IngredientMasterEntry> = {};

    for (const ws of wb.worksheets) {
        const headers = headerIndexMap(ws.getRow(1));
        const codeCol = col(headers, 'internal sku code');
        if (!codeCol) continue;

        const nameCol = col(headers, 'internal sku name') ?? 1;
        const displayCol = col(headers, 'user display name') ?? 3;
        const subCol = col(headers, 'sub text') ?? 4;
        const colorCol = col(headers, 'color') ?? 5;
        const typeCol = col(headers, 'type') ?? 6;
        const ingredientsCol = col(headers, 'ingredients') ?? 7;

        for (let r = 2; r <= ws.rowCount; r++) {
            const row = ws.getRow(r);
            const skuCode = cellText(row.getCell(codeCol)).toUpperCase();
            if (!skuCode.startsWith('UV-')) continue;

            master[skuCode] = {
                skuCode,
                internalSkuName: cellText(row.getCell(nameCol)) || skuCode,
                userDisplayName: cellText(row.getCell(displayCol)),
                subText: cellText(row.getCell(subCol)),
                color: cellText(row.getCell(colorCol)),
                type: cellText(row.getCell(typeCol)),
                ingredients: cellText(row.getCell(ingredientsCol)),
            };
        }
    }

    return master;
}

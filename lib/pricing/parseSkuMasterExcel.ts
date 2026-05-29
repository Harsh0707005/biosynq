import ExcelJS from 'exceljs';
import type { CostType, SkuEntry } from './skuMasterTypes';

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

function cellNumber(cell: ExcelJS.Cell): number {
  const v = cell.value;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'object' && v !== null && 'result' in v) {
    const n = Number((v as { result?: unknown }).result);
    if (Number.isFinite(n)) return n;
  }
  const t = cellText(cell).replace(/[,₹]/g, '');
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : NaN;
}

function parseCostType(raw: string): CostType {
  const u = raw.toUpperCase().replace(/\s+/g, '_').trim();
  if (u === 'PER_KG') return 'PER_KG';
  if (u === 'PER_SACHET') return 'PER_SACHET';
  return 'PER_TABLET';
}

/** Infer default daily units when Excel has no dose column (PER_KG: grams/day from name/code). */
export function inferDefaultDailyUnits(
  costType: CostType,
  internalName: string,
  skuCode: string,
): number {
  if (costType === 'PER_TABLET' || costType === 'PER_SACHET') return 1;
  const hay = `${internalName} ${skuCode}`;
  const m = hay.match(/(\d+(?:\.\d+)?)\s*G\b/i);
  if (m) {
    const n = parseFloat(m[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 5;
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
 * Parse SKU master rows from all worksheets that contain the standard header row.
 */
export async function parseSkuMasterWorkbook(
  input: string | Buffer | ArrayBuffer,
): Promise<Record<string, SkuEntry>> {
  const wb = new ExcelJS.Workbook();
  if (typeof input === 'string') {
    await wb.xlsx.readFile(input);
  } else {
    const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
    await wb.xlsx.load(buf as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
  }

  const master: Record<string, SkuEntry> = {};

  for (const ws of wb.worksheets) {
    const headerRow = ws.getRow(1);
    const headers = headerIndexMap(headerRow);
    const codeCol = col(headers, 'internal sku code');
    if (!codeCol) continue;

    const nameCol = col(headers, 'internal sku name') ?? 1;
    const displayCol = col(headers, 'user display name') ?? 5;
    const subCol = col(headers, 'sub text') ?? 6;
    const costCol = col(headers, 'cost') ?? 7;
    const costTypeCol = col(headers, 'cost type') ?? 8;
    const mrpCol =
      col(headers, 'competition equivalent mrp', 'competition mrp') ?? 11;
    const colorCol = col(headers, 'color') ?? 15;
    const typeCol = col(headers, 'type') ?? 16;

    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const skuCode = cellText(row.getCell(codeCol)).toUpperCase();
      if (!skuCode.startsWith('UV-')) continue;

      const internalName = cellText(row.getCell(nameCol));
      const displayName = cellText(row.getCell(displayCol)) || internalName;
      const subText = cellText(row.getCell(subCol));
      const costPerUnit = cellNumber(row.getCell(costCol));
      const competitionMRPPerUnit = cellNumber(row.getCell(mrpCol));
      const costType = parseCostType(cellText(row.getCell(costTypeCol)));

      if (!Number.isFinite(costPerUnit) || !Number.isFinite(competitionMRPPerUnit)) {
        continue;
      }

      master[skuCode] = {
        skuCode,
        internalName: internalName || skuCode,
        displayName,
        subText,
        costPerUnit,
        competitionMRPPerUnit,
        costType,
        defaultDailyUnits: inferDefaultDailyUnits(
          costType,
          internalName,
          skuCode,
        ),
        pillColor: cellText(row.getCell(colorCol)),
        pillType: cellText(row.getCell(typeCol)),
      };
    }
  }

  return master;
}

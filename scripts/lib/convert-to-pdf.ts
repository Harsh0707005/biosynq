import path from 'node:path';
import { createRequire } from 'node:module';
import { promises as fs } from 'node:fs';

import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import mdToPdf from 'md-to-pdf';

const require = createRequire(import.meta.url);
const { convert: convertDocxWithNpm } = require('docx2pdf-converter') as {
  convert: (inputPath: string, outputPath: string, keepActive?: boolean) => void;
};

function formatCellValue(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
    return String(v);
  }
  if (v instanceof Date) {
    return v.toISOString();
  }
  if (typeof v === 'object' && v !== null) {
    const o = v as Record<string, unknown>;
    if (typeof o.text === 'string') return o.text;
    if ('richText' in o && Array.isArray(o.richText)) {
      return (o.richText as { text?: string }[])
        .map((t) => (typeof t.text === 'string' ? t.text : ''))
        .join('');
    }
    if ('result' in o) return String(o.result);
  }
  return String(v);
}

/** Pure JS: first worksheet → simple grid PDF (good enough for SKU lists). */
async function convertXlsxToPdf(sourcePath: string, destPdf: string): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(sourcePath);
  const sheet = workbook.worksheets[0];
  if (!sheet) {
    throw new Error('Excel workbook has no worksheets.');
  }

  const rows: string[][] = [];
  sheet.eachRow((row) => {
    const values = row.values as unknown[];
    const cells: string[] = [];
    for (let i = 1; i < values.length; i++) {
      cells.push(formatCellValue(values[i]));
    }
    rows.push(cells);
  });

  if (rows.length === 0) {
    throw new Error('Worksheet is empty.');
  }

  const colCount = Math.max(...rows.map((r) => r.length), 0);
  const doc = new jsPDF({
    orientation: colCount > 12 ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  autoTable(doc, {
    body: rows,
    styles: { fontSize: colCount > 20 ? 5 : 7, cellPadding: 1.5, overflow: 'linebreak' },
    margin: { top: 36, right: 24, bottom: 24, left: 24 },
  });

  const out = doc.output('arraybuffer');
  await fs.writeFile(destPdf, Buffer.from(out));
}

/**
 * Converts a supported document to PDF into `workDir` and returns the PDF path.
 * - `.md` → `md-to-pdf` (Puppeteer)
 * - `.docx` → [docx2pdf-converter](https://www.npmjs.com/package/docx2pdf-converter) (macOS: `textutil`, Windows: PowerShell, Linux: `unoconv`)
 * - `.xlsx` → ExcelJS + jsPDF (no Office / LibreOffice)
 */
export async function convertSourceFileToPdf(sourcePath: string, workDir: string): Promise<string> {
  const ext = path.extname(sourcePath).toLowerCase();
  const base = path.basename(sourcePath, ext);
  const destPdf = path.join(workDir, `${base}.pdf`);

  if (ext === '.pdf') {
    await fs.copyFile(sourcePath, destPdf);
    return destPdf;
  }

  if (ext === '.md') {
    await mdToPdf(
      { path: sourcePath },
      {
        dest: destPdf,
        basedir: path.dirname(sourcePath),
      },
    );
    await fs.access(destPdf);
    return destPdf;
  }

  if (ext === '.docx') {
    try {
      convertDocxWithNpm(sourcePath, destPdf, false);
    } catch (e) {
      const hint =
        process.platform === 'linux'
          ? ' On Linux, `docx2pdf-converter` uses `unoconv` (install: e.g. `apt install unoconv` and a PDF export backend).'
          : '';
      throw new Error(
        `docx → PDF failed (docx2pdf-converter).${hint} Original: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
    await fs.access(destPdf);
    return destPdf;
  }

  if (ext === '.xlsx') {
    await convertXlsxToPdf(sourcePath, destPdf);
    await fs.access(destPdf);
    return destPdf;
  }

  throw new Error(`Unsupported extension for PDF conversion: ${ext}`);
}

export function pdfMimeType(): string {
  return 'application/pdf';
}

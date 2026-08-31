import fs from 'fs';
import path from 'path';
import { parseSkuMasterWorkbook } from './parseSkuMasterExcel';
import type { SkuEntry } from './skuMasterTypes';

const DEFAULT_RELATIVE_PATH = 'docs/Uveraa_SKU_Master_List.xlsx';

let cache: Record<string, SkuEntry> | null = null;
let cacheMtimeMs: number | null = null;
let cachePath: string | null = null;
let loadPromise: Promise<Record<string, SkuEntry>> | null = null;

export function resolveSkuMasterXlsxPath(): string {
  const fromEnv = process.env.SKU_MASTER_XLSX_PATH?.trim();
  if (fromEnv) {
    return path.isAbsolute(fromEnv) ? fromEnv : path.join(process.cwd(), fromEnv);
  }
  return path.join(process.cwd(), DEFAULT_RELATIVE_PATH);
}

export function getSkuMasterSourcePath(): string {
  return resolveSkuMasterXlsxPath();
}

/**
 * Load (or reload) SKU master from Excel. Invalidates cache when file mtime changes.
 */
export async function loadSkuMasterFromExcel(
  force = false,
): Promise<Record<string, SkuEntry>> {
  const filePath = resolveSkuMasterXlsxPath();

  if (!fs.existsSync(filePath)) {
    throw new Error(
      `SKU master Excel not found at ${filePath}. Set SKU_MASTER_XLSX_PATH or add docs/Uveraa_SKU_Master_List.xlsx.`,
    );
  }

  const stat = fs.statSync(filePath);
  if (
    !force &&
    cache &&
    cachePath === filePath &&
    cacheMtimeMs === stat.mtimeMs
  ) {
    return cache;
  }

  if (!force && loadPromise) {
    return loadPromise;
  }

  loadPromise = (async () => {
    const master = await parseSkuMasterWorkbook(filePath);
    const count = Object.keys(master).length;
    if (count === 0) {
      throw new Error(
        `No SKU rows parsed from ${filePath}. Check worksheet headers (Internal SKU Code, Cost, etc.).`,
      );
    }
    cache = master;
    cachePath = filePath;
    cacheMtimeMs = stat.mtimeMs;
    return master;
  })();

  try {
    return await loadPromise;
  } finally {
    loadPromise = null;
  }
}

export async function ensureSkuMasterLoaded(): Promise<Record<string, SkuEntry>> {
  return loadSkuMasterFromExcel(false);
}

/** Sync access after {@link ensureSkuMasterLoaded} (server boot or route handler). */
export function getSkuMaster(): Record<string, SkuEntry> {
  if (!cache) {
    throw new Error(
      'SKU master not loaded. Call ensureSkuMasterLoaded() before using getSkuMaster().',
    );
  }
  return cache;
}

export function invalidateSkuMasterCache(): void {
  cache = null;
  cacheMtimeMs = null;
  cachePath = null;
}

/**
 * Validate an uploaded SKU master workbook, overwrite the live Excel path, and
 * refresh the in-memory cache so pricing/ops pick up the new file immediately.
 */
export async function persistSkuMasterXlsx(
  fileBytes: Buffer,
): Promise<{ path: string; rowCount: number }> {
  const master = await parseSkuMasterWorkbook(fileBytes);
  const rowCount = Object.keys(master).length;
  if (rowCount === 0) {
    throw new Error(
      'No SKU rows parsed. Check worksheet headers (Internal SKU Code, Cost, etc.).',
    );
  }

  const filePath = resolveSkuMasterXlsxPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, fileBytes);

  cache = master;
  cachePath = filePath;
  cacheMtimeMs = fs.statSync(filePath).mtimeMs;
  loadPromise = null;

  return { path: filePath, rowCount };
}

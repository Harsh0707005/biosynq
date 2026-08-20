import fs from 'fs';
import path from 'path';
import { parseIngredientMasterWorkbook } from './parseIngredientMasterExcel';
import type { IngredientMasterEntry } from './ingredientMasterTypes';

const DEFAULT_RELATIVE_PATH = 'docs/Uveraa_Ingredient_Master_List.xlsx';

let cache: Record<string, IngredientMasterEntry> | null = null;
let cacheMtimeMs: number | null = null;
let cachePath: string | null = null;
let loadPromise: Promise<Record<string, IngredientMasterEntry>> | null = null;

export function resolveIngredientMasterXlsxPath(): string {
    const fromEnv = process.env.INGREDIENT_MASTER_XLSX_PATH?.trim();
    if (fromEnv) {
        return path.isAbsolute(fromEnv) ? fromEnv : path.join(process.cwd(), fromEnv);
    }
    return path.join(process.cwd(), DEFAULT_RELATIVE_PATH);
}

export function getIngredientMasterSourcePath(): string {
    return resolveIngredientMasterXlsxPath();
}

/**
 * Load ingredient master from Excel. Returns {} when the file is missing.
 * Invalidates cache when file mtime changes.
 */
export async function loadIngredientMasterFromExcel(
    force = false,
): Promise<Record<string, IngredientMasterEntry>> {
    const filePath = resolveIngredientMasterXlsxPath();

    if (!fs.existsSync(filePath)) {
        cache = {};
        cachePath = filePath;
        cacheMtimeMs = null;
        return cache;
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
        const master = await parseIngredientMasterWorkbook(filePath);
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

export async function ensureIngredientMasterLoaded(): Promise<Record<string, IngredientMasterEntry>> {
    return loadIngredientMasterFromExcel(false);
}

/** Sync access after {@link ensureIngredientMasterLoaded}. */
export function getIngredientMaster(): Record<string, IngredientMasterEntry> {
    return cache ?? {};
}

export function invalidateIngredientMasterCache(): void {
    cache = null;
    cacheMtimeMs = null;
    cachePath = null;
}

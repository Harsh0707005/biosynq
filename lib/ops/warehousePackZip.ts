import JSZip from 'jszip';

/** Folder names inside the warehouse pack zip — keep these exact for ops extraction. */
export const WAREHOUSE_PACK_BOX_INSERT = 'Box Insert';
export const WAREHOUSE_PACK_STICKERS = 'Stickers';
export const WAREHOUSE_PACK_OPS_USE = 'Ops Use';

export const WAREHOUSE_PACK_FOLDERS = [
    WAREHOUSE_PACK_BOX_INSERT,
    WAREHOUSE_PACK_STICKERS,
    WAREHOUSE_PACK_OPS_USE,
] as const;

export type WarehousePackFolder = (typeof WAREHOUSE_PACK_FOLDERS)[number];

export function sanitizeOpsFilenamePart(value: string): string {
    return value.replace(/[^a-zA-Z0-9_-]/g, '_');
}

/** Single parent folder wrapping the three ops folders. */
export function warehousePackRootName(uvOrderId: string): string {
    return `UVERAA_Warehouse_Pack_${sanitizeOpsFilenamePart(uvOrderId)}`;
}

export type ZipFileData = string | Uint8Array | Buffer;

export interface WarehousePackZip {
    zip: JSZip;
    rootName: string;
    addFile: (folder: WarehousePackFolder, filename: string, data: ZipFileData) => void;
    addReadme: (text: string) => void;
}

/**
 * Starts a warehouse pack with exactly one parent folder and three subfolders
 * (created even when empty so extraction always has the same layout).
 */
export function createWarehousePackZip(uvOrderId: string): WarehousePackZip {
    const zip = new JSZip();
    const rootName = warehousePackRootName(uvOrderId);
    const root = zip.folder(rootName);
    if (!root) throw new Error('Failed to create warehouse pack root folder');
    for (const folder of WAREHOUSE_PACK_FOLDERS) {
        if (!root.folder(folder)) {
            throw new Error(`Failed to create warehouse pack folder: ${folder}`);
        }
    }

    return {
        zip,
        rootName,
        addFile(folder, filename, data) {
            root.file(`${folder}/${filename}`, data as string | Uint8Array);
        },
        addReadme(text) {
            root.file('README_MISSING_DOCS.txt', text);
        },
    };
}

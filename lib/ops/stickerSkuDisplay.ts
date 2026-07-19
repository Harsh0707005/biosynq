import type { SkuEntry } from '@/lib/pricing/skuMasterTypes';
import { skuPickForm } from '@/lib/ops/skuOpsMeta';

/** Exact Color column value from SKU master Excel — no remapping. */
export function stickerColorLabel(sku: SkuEntry): string {
    return (sku.pillColor || '').trim();
}

/** Sticker back line: e.g. "Small Round Tablet" */
export function stickerFormLabel(sku: SkuEntry): string {
    const form = skuPickForm(sku);
    const excelType = (sku.pillType || '').trim();

    if (excelType.toLowerCase().includes('powder')) return 'Powder';
    if (form === 'Softgel') return 'Large Oval Softgel';
    if (form === 'Tablet') {
        if (excelType.toLowerCase().includes('round')) return excelType;
        return 'Small Round Tablet';
    }
    if (form === 'Capsule') return 'Medium Capsule';
    if (form === 'Sachet') return 'Powder Sachet';
    if (form === 'Powder') return 'Powder';
    if (form === 'Gummy') return 'Gummy';
    if (excelType) return excelType;
    return form;
}

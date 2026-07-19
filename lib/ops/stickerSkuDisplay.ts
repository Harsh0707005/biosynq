import type { SkuEntry } from '@/lib/pricing/skuMasterTypes';

/** Exact Color column value from SKU master Excel — no remapping. */
export function stickerColorLabel(sku: SkuEntry): string {
    return (sku.pillColor || '').trim();
}

/** Exact Type column value from SKU master Excel — no remapping. */
export function stickerFormLabel(sku: SkuEntry): string {
    return (sku.pillType || '').trim();
}

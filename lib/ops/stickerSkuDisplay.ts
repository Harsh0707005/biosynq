import type { SkuEntry } from '@/lib/pricing/skuMasterTypes';
import { skuPickForm } from '@/lib/ops/skuOpsMeta';

/** Map SKU master "Random Color N" to warehouse-friendly color names. */
const RANDOM_COLOR_MAP: Record<string, string> = {
    'Random Color 1': 'Pale Yellow',
    'Random Color 2': 'Pink',
    'Random Color 3': 'Amber',
    'Random Color 4': 'Brown',
    'Random Color 5': 'Green',
    'Random Color 6': 'Cream',
    'Random Color 7': 'White',
    'Random Color 8': 'Light Blue',
    'Random Color 9': 'Orange',
    'Random Color 10': 'Purple',
    'Random Color 11': 'Tan',
    'Random Color 12': 'Gold',
    'Random Color 13': 'Red',
    'Random Color 14': 'Grey',
    'Random Color 15': 'Yellow',
    'Random Color 16': 'Teal',
    'Random Color 17': 'Lavender',
    'Random Color 18': 'Peach',
    'Random Color 19': 'Mint',
    'Random Color 20': 'Ivory',
};

const FALLBACK_COLORS = [
    'White',
    'Pale Yellow',
    'Pink',
    'Amber',
    'Brown',
    'Green',
    'Cream',
];

export function stickerColorLabel(sku: SkuEntry): string {
    const raw = (sku.pillColor || '').trim();
    if (!raw) return 'White';
    if (RANDOM_COLOR_MAP[raw]) return RANDOM_COLOR_MAP[raw];
    const m = raw.match(/Random Color\s*(\d+)/i);
    if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > 0) {
            return FALLBACK_COLORS[(n - 1) % FALLBACK_COLORS.length];
        }
    }
    if (/^#[0-9a-f]{3,8}$/i.test(raw) || raw.length < 40) return raw;
    return 'White';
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

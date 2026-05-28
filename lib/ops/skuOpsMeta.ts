import { findSkuByName } from '@/lib/pricing/skuMasterCore';
import type { SkuEntry } from '@/lib/pricing/skuMasterTypes';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import {
    kitQuantityMeta,
    stackProtocolDays,
    type StackQtyInput,
} from '@/lib/pricing/stackKitQuantity';

export type TimingSlotId =
    | 'EMPTY_STOMACH'
    | 'WITH_BREAKFAST'
    | 'WITH_LUNCH'
    | 'WITH_DINNER'
    | 'BEDTIME'
    | 'POST_WORKOUT';

export const TIMING_SLOT_ORDER: { id: TimingSlotId; label: string }[] = [
    { id: 'EMPTY_STOMACH', label: 'EMPTY STOMACH' },
    { id: 'WITH_BREAKFAST', label: 'WITH BREAKFAST' },
    { id: 'WITH_LUNCH', label: 'WITH LUNCH' },
    { id: 'WITH_DINNER', label: 'WITH DINNER' },
    { id: 'BEDTIME', label: 'BEDTIME' },
    { id: 'POST_WORKOUT', label: 'POST WORKOUT' },
];

/** Default sachet slot per SKU code (clinical ops convention). */
const DEFAULT_SKU_TIMING: Partial<Record<string, TimingSlotId>> = {
    'UV-IRON25_FOL200': 'EMPTY_STOMACH',
    'UV-D3K2-2000IU_50MCG': 'WITH_BREAKFAST',
    'UV-D3K2-5000IU_100MCG': 'WITH_BREAKFAST',
    'UV-OMEGA3-E550_D350': 'WITH_BREAKFAST',
    'UV-DHA-EPA-ALGAL': 'WITH_BREAKFAST',
    'UV-DHA-250MG': 'WITH_BREAKFAST',
    'UV-MVM-MENS': 'WITH_BREAKFAST',
    'UV-MVM-WOMENS': 'WITH_BREAKFAST',
    'UV-B12-1500MCG': 'WITH_BREAKFAST',
    'UV-VITC-500MG': 'WITH_BREAKFAST',
    'UV-FOL-400MCG': 'WITH_BREAKFAST',
    'UV-ZINC-20MG': 'WITH_DINNER',
    'UV-MG-BIS-200MG': 'BEDTIME',
    'UV-ASHWA-600MG': 'BEDTIME',
    'UV-SLEEP-V300_P250_C150_H50': 'BEDTIME',
    'UV-THEANINE-200MG': 'BEDTIME',
    'UV-PRO-LR5_LP5_BL5_BS1': 'WITH_BREAKFAST',
    'UV-CUR500_BOS300_HA120': 'WITH_DINNER',
    'UV-MT-300MG': 'WITH_DINNER',
    'UV-NAC-600MG': 'WITH_DINNER',
    'UV-LIVER-MT300_NAC600_Q10100': 'WITH_DINNER',
    'UV-PCOS-MI2000_DCI50_NAC600': 'WITH_BREAKFAST',
    'UV-WHEY-32G': 'POST_WORKOUT',
    'UV-PLANTPRO-30G': 'POST_WORKOUT',
    'UV-CREATINE-3G': 'POST_WORKOUT',
    'UV-ELECTRO-AMINO': 'POST_WORKOUT',
    'UV-CARNITINE-1000MG': 'POST_WORKOUT',
    'UV-GREENS-BLEND': 'WITH_BREAKFAST',
    'UV-COLL10G_C80_HA50': 'WITH_BREAKFAST',
    'UV-PREB-FIBER': 'WITH_DINNER',
    'UV-BIOTIN-5000MCG': 'WITH_BREAKFAST',
};

export interface OpsStackItem {
    skuCode?: string;
    name?: string;
    displayName?: string;
    dosagePerDay?: string;
    dosage?: string;
    frequency?: string;
    timing?: string;
    durationWeeks?: number;
    durationDays?: number;
    reason?: string;
    category?: string;
    tier?: 'mandatory' | 'optional';
}

export interface PickLineItem {
    skuCode: string;
    supplement: string;
    form: string;
    qty: number;
    qtyUnit: string;
    dailyUnits: number;
    protocolDays: number;
    timingSlot: TimingSlotId;
    sachetLine: string;
    tier: 'mandatory' | 'optional';
}

function resolveSku(item: OpsStackItem): SkuEntry | null {
    const master = getSkuMaster();
    const code = String(item.skuCode ?? '').trim();
    if (code && master[code]) return master[code];
    const name = String(item.name ?? item.displayName ?? '').trim();
    if (!name) return null;
    return findSkuByName(name, master);
}

export function skuPickForm(sku: SkuEntry): string {
    if (sku.costType === 'PER_SACHET') return 'Sachet';
    if (sku.costType === 'PER_KG') return 'Powder';
    const n = sku.internalName.toLowerCase();
    if (n.includes('softgel') || (n.includes('omega') && !n.includes('powder'))) return 'Softgel';
    if (n.includes('tablet') || n.includes('multivitamin') || n.includes(' b-complex')) return 'Tablet';
    if (n.includes('gummy')) return 'Gummy';
    return 'Capsule';
}

function inferTimingFromText(text: string): TimingSlotId | null {
    const t = text.toLowerCase();
    if (t.includes('empty stomach') || t.includes('fasting') || t.includes('before food')) {
        return 'EMPTY_STOMACH';
    }
    if (t.includes('breakfast') || t.includes('morning meal')) return 'WITH_BREAKFAST';
    if (t.includes('lunch') || t.includes('midday') || t.includes('afternoon meal')) return 'WITH_LUNCH';
    if (t.includes('dinner') || t.includes('evening meal') || t.includes('with food')) return 'WITH_DINNER';
    if (t.includes('bedtime') || t.includes('before bed') || t.includes('night')) return 'BEDTIME';
    if (t.includes('workout') || t.includes('post exercise') || t.includes('training')) {
        return 'POST_WORKOUT';
    }
    return null;
}

export function inferTimingSlot(item: OpsStackItem, sku: SkuEntry | null): TimingSlotId {
    const fromFreq = inferTimingFromText(
        String(item.frequency ?? item.timing ?? item.dosagePerDay ?? item.dosage ?? ''),
    );
    if (fromFreq) return fromFreq;

    const code = sku?.skuCode ?? String(item.skuCode ?? '');
    if (code && DEFAULT_SKU_TIMING[code]) return DEFAULT_SKU_TIMING[code]!;

    const name = (sku?.displayName ?? item.name ?? '').toLowerCase();
    if (name.includes('iron')) return 'EMPTY_STOMACH';
    if (name.includes('magnesium') || name.includes('ashwagandha') || name.includes('sleep')) {
        return 'BEDTIME';
    }
    if (name.includes('zinc')) return 'WITH_DINNER';
    if (name.includes('omega') || name.includes('dha') || name.includes('vitamin d')) {
        return 'WITH_BREAKFAST';
    }
    if (name.includes('whey') || name.includes('creatine') || name.includes('carnitine')) {
        return 'POST_WORKOUT';
    }

    return 'WITH_BREAKFAST';
}

function unitShort(form: string, count: number): string {
    const n = Math.max(1, Math.round(count));
    if (form === 'Softgel') return n === 1 ? '1 softgel' : `${n} softgels`;
    if (form === 'Tablet') return n === 1 ? '1 tab' : `${n} tabs`;
    if (form === 'Sachet') return n === 1 ? '1 sachet' : `${n} sachets`;
    if (form === 'Powder') return n === 1 ? '1 scoop' : `${n} scoops`;
    return n === 1 ? '1 cap' : `${n} caps`;
}

/** Display label for pick sheet row (matches warehouse sheet style). */
export function pickSheetSupplementLabel(sku: SkuEntry, form: string): string {
    const base = sku.displayName;
    if (form === 'Softgel' && !base.toLowerCase().includes('omega')) {
        return `${base} (EPA / DHA)`;
    }
    if (sku.skuCode === 'UV-D3K2-2000IU_50MCG' || sku.skuCode === 'UV-D3K2-5000IU_100MCG') {
        return 'Vitamin D3 + K2';
    }
    if (sku.skuCode === 'UV-MG-BIS-200MG') return 'Magnesium Bisglycinate';
    if (sku.skuCode === 'UV-IRON25_FOL200') return 'Iron (Ferrous Bisglycinate)';
    if (sku.skuCode === 'UV-ASHWA-600MG') return 'Ashwagandha KSM-66';
    if (sku.skuCode === 'UV-OMEGA3-E550_D350') return 'Omega-3 (EPA / DHA)';
    if (sku.skuCode === 'UV-MVM-MENS' || sku.skuCode === 'UV-MVM-WOMENS') return 'Vitamin B-Complex';
    if (sku.skuCode === 'UV-ZINC-20MG') return 'Zinc Bisglycinate';
    return base;
}

export function buildSachetLine(sku: SkuEntry, item: OpsStackItem, form: string): string {
    const { dailyUnits } = kitQuantityMeta(item as StackQtyInput, sku);
    const label = pickSheetSupplementLabel(sku, form);
    return `${label} ${unitShort(form, dailyUnits)}`;
}

export function stackItemsToPickLines(
    mandatory: OpsStackItem[],
    optional: OpsStackItem[],
): PickLineItem[] {
    const mapItems = (items: OpsStackItem[], tier: 'mandatory' | 'optional') =>
        items
            .map((raw): PickLineItem | null => {
                const sku = resolveSku(raw);
                if (!sku) return null;
                const form = skuPickForm(sku);
                const { qty, qtyUnit, dailyUnits, protocolDays } = kitQuantityMeta(
                    raw as StackQtyInput,
                    sku,
                );
                const timingSlot = inferTimingSlot(raw, sku);
                return {
                    skuCode: sku.skuCode,
                    supplement: pickSheetSupplementLabel(sku, form),
                    form,
                    qty,
                    qtyUnit,
                    dailyUnits,
                    protocolDays,
                    timingSlot,
                    sachetLine: buildSachetLine(sku, raw, form),
                    tier,
                };
            })
            .filter((x): x is PickLineItem => x != null);

    return [...mapItems(mandatory, 'mandatory'), ...mapItems(optional, 'optional')];
}

export function totalPickUnits(lines: PickLineItem[]): number {
    return lines.reduce((sum, l) => {
        if (l.form === 'Powder') return sum;
        return sum + l.qty;
    }, 0);
}

export function summaryDurationDays(item: OpsStackItem): number {
    return stackProtocolDays(item as StackQtyInput);
}

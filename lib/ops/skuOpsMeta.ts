import { findSkuByName } from '@/lib/pricing/skuMasterCore';
import type { SkuEntry } from '@/lib/pricing/skuMasterTypes';
import { getSkuMaster } from '@/lib/pricing/skuMasterServer';
import {
    kitQuantityMeta,
    type StackQtyInput,
} from '@/lib/pricing/stackKitQuantity';
import {
    buildSachetLine,
    inferTimingSlot,
    pickSheetSupplementLabel,
    skuPickForm,
    type OpsStackItem,
    type PickLineItem,
} from '@/lib/ops/skuOpsMetaCore';

export type { TimingSlotId, OpsStackItem, PickLineItem } from '@/lib/ops/skuOpsMetaCore';
export {
    TIMING_SLOT_ORDER,
    skuPickForm,
    inferTimingSlot,
    pickSheetSupplementLabel,
    buildSachetLine,
    totalPickUnits,
    summaryDurationDays,
} from '@/lib/ops/skuOpsMetaCore';

function resolveSku(item: OpsStackItem): SkuEntry | null {
    const master = getSkuMaster();
    const code = String(item.skuCode ?? '').trim();
    if (code && master[code]) return master[code];
    const name = String(item.name ?? item.displayName ?? '').trim();
    if (!name) return null;
    return findSkuByName(name, master);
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
                const { qty, qtyUnit, dailyUnits, protocolDays, activeDays } = kitQuantityMeta(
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
                    activeDays,
                    timingSlot,
                    sachetLine: buildSachetLine(sku, raw, form),
                    tier,
                };
            })
            .filter((x): x is PickLineItem => x != null);

    return [...mapItems(mandatory, 'mandatory'), ...mapItems(optional, 'optional')];
}

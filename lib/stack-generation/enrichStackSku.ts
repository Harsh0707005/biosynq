import { findSkuByName } from '@/lib/pricing/skuMasterCore';
import type { SkuEntry } from '@/lib/pricing/skuMasterTypes';
import {
    inferTimingSlot,
    skuPickForm,
    type OpsStackItem,
    type TimingSlotId,
} from '@/lib/ops/skuOpsMetaCore';
import { TIMING_SLOT_USER_LABELS } from '@/lib/ops/stickerSlotLabels';
import {
    normalizeDurationWeeks,
    stackDurationDays,
} from '@/lib/stack-generation/stackDuration';

export type EnrichedStackItem = OpsStackItem & {
    timingSlot?: TimingSlotId;
};

export type StackWithItems = {
    mandatory: unknown[];
    optional: unknown[];
};

function resolveSkuEntry(
    item: OpsStackItem,
    registry?: Record<string, SkuEntry> | null,
): SkuEntry | null {
    if (!registry) return null;
    const code = String(item.skuCode ?? '').trim();
    if (code && registry[code]) return registry[code];
    const name = String(item.name ?? item.displayName ?? '').trim();
    if (!name) return null;
    return findSkuByName(name, registry);
}

function defaultDosageFromSku(sku: SkuEntry): string {
    const units = sku.defaultDailyUnits > 0 ? sku.defaultDailyUnits : 1;
    const form = skuPickForm(sku);
    const word = (n: number, singular: string, plural: string) =>
        n === 1 ? singular : plural;

    switch (form) {
        case 'Tablet':
            return `${units} ${word(units, 'tablet', 'tablets')}/day`;
        case 'Softgel':
            return `${units} ${word(units, 'softgel', 'softgels')}/day`;
        case 'Capsule':
            return `${units} ${word(units, 'capsule', 'capsules')}/day`;
        case 'Sachet':
        case 'Powder':
            return `${units} ${word(units, 'sachet', 'sachets')}/day`;
        case 'Gummy':
            return `${units} ${word(units, 'gummy', 'gummies')}/day`;
        default:
            return `${units}/day`;
    }
}

function timingLabel(slot: TimingSlotId): string {
    return TIMING_SLOT_USER_LABELS[slot] ?? slot;
}

/**
 * Fill dosage, frequency/timing, duration, and timing slot on a stack SKU row.
 * Safe to call repeatedly — preserves explicit doctor/LLM values when present.
 */
export function enrichStackItem(
    raw: unknown,
    registry?: Record<string, SkuEntry> | null,
): EnrichedStackItem {
    const base =
        raw && typeof raw === 'object' && !Array.isArray(raw)
            ? ({ ...(raw as OpsStackItem) } as OpsStackItem)
            : ({} as OpsStackItem);

    const sku = resolveSkuEntry(base, registry);
    const durationWeeks = normalizeDurationWeeks(base.durationWeeks ?? 4);
    const durationDays = stackDurationDays({
        durationWeeks,
        durationDays: base.durationDays,
    });

    const rawExtra = base as OpsStackItem & { dose?: string };

    let dosagePerDay =
        (typeof base.dosagePerDay === 'string' && base.dosagePerDay.trim()) ||
        (typeof base.dosage === 'string' && base.dosage.trim()) ||
        (typeof rawExtra.dose === 'string' && rawExtra.dose.trim()) ||
        '';

    if (!dosagePerDay && sku) {
        dosagePerDay = defaultDosageFromSku(sku);
    }

    const skuCode = String(base.skuCode ?? sku?.skuCode ?? '').trim();
    const name = String(base.name ?? base.displayName ?? sku?.displayName ?? skuCode).trim();

    const withDosage: OpsStackItem = {
        ...base,
        skuCode: skuCode || name,
        name: name || skuCode,
        dosagePerDay: dosagePerDay || base.dosagePerDay,
        dosage: base.dosage ?? dosagePerDay,
        durationWeeks,
        durationDays,
    };

    const timingSlot = inferTimingSlot(withDosage, sku);
    const frequency =
        (typeof base.frequency === 'string' && base.frequency.trim()) ||
        (typeof base.timing === 'string' && base.timing.trim()) ||
        timingLabel(timingSlot);

    return {
        ...withDosage,
        frequency,
        timing: base.timing?.trim() ? base.timing : frequency,
        timingSlot,
    };
}

export function enrichStack(
    stack: StackWithItems,
    registry?: Record<string, SkuEntry> | null,
): {
    mandatory: EnrichedStackItem[];
    optional: EnrichedStackItem[];
} {
    return {
        mandatory: (stack.mandatory ?? []).map((item) => enrichStackItem(item, registry)),
        optional: (stack.optional ?? []).map((item) => enrichStackItem(item, registry)),
    };
}

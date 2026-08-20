import {
    stackItemsToPickLines,
    skuPickForm,
    type OpsStackItem,
    type TimingSlotId,
} from '@/lib/ops/skuOpsMeta';
import {
    buildAllergenAdvisory,
    DEFAULT_ADDITIVES,
    ingredientDeclaration,
} from '@/lib/ops/outerBoxStickerData';
import { stickerColorLabel, stickerFormLabel } from '@/lib/ops/stickerSkuDisplay';
import { TIMING_SLOT_USER_LABELS } from '@/lib/ops/stickerSlotLabels';
import { TIMING_SLOT_ORDER } from '@/lib/ops/skuOpsMetaCore';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import type { SkuEntry } from '@/lib/pricing/skuMasterTypes';

export interface BoxInsertScheduleRow {
    index: number;
    name: string;
    supportLabel: string;
    lookFor: string;
    dosage: string;
}

export interface BoxInsertScheduleSlot {
    slotLabel: string;
    rows: BoxInsertScheduleRow[];
}

export interface BoxInsertSupplementItem {
    index: number;
    name: string;
    supportLabel: string;
    supportLabelUpper: string;
    lookFor: string;
    pillColor: string;
    pillType: string;
    dosage: string;
    timingLabel: string;
    ingredients: string;
}

export interface BoxInsertData {
    customerName: string;
    orderId: string;
    orderDateLabel: string;
    supplementCount: number;
    scheduleSlotCount: number;
    scheduleSlots: BoxInsertScheduleSlot[];
    supplements: BoxInsertSupplementItem[];
    additives: string;
    allergenAdvisory: string;
}

function formatOrderDateLabel(d: Date): string {
    return d.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
}

function splitSkuDisplay(
    sku: SkuEntry | undefined,
    fallback: string,
): { name: string; support: string } {
    const display = sku?.displayName?.trim() || fallback;
    const dash = display.indexOf(' – ');
    if (dash > 0) {
        return {
            name: display.slice(0, dash).trim(),
            support: display.slice(dash + 3).trim(),
        };
    }
    return { name: display, support: sku?.subText?.trim() ?? '' };
}

function lookForLabel(sku: SkuEntry | undefined, form: string): string {
    const color = sku ? stickerColorLabel(sku) : '';
    const type = sku ? stickerFormLabel(sku) : form;
    if (color && type) return `${color} · ${type}`;
    return color || type || form;
}

function dosageLabel(): string {
    return 'Daily';
}

function slotHeaderLabel(slot: TimingSlotId): string {
    return TIMING_SLOT_ORDER.find((s) => s.id === slot)?.label ?? slot;
}

export function buildBoxInsertData(input: {
    customerName: string;
    orderId: string;
    orderDate: Date;
    mandatory: OpsStackItem[];
    optional: OpsStackItem[];
}): BoxInsertData | null {
    const pickLines = stackItemsToPickLines(input.mandatory, input.optional);
    if (pickLines.length === 0) return null;

    const master = getSkuMaster();
    const allItems = [...input.mandatory, ...input.optional];
    const resolved: { sku: SkuEntry; form: string }[] = [];

    const supplements: BoxInsertSupplementItem[] = pickLines.map((line, i) => {
        const sku = master[line.skuCode];
        const rawItem = allItems.find((item) => String(item.skuCode ?? '') === line.skuCode);
        if (sku) resolved.push({ sku, form: skuPickForm(sku) });

        const { name, support } = splitSkuDisplay(sku, line.supplement);
        const pillColor = sku ? stickerColorLabel(sku) : '';
        const pillType = sku ? stickerFormLabel(sku) : line.form;

        return {
            index: i + 1,
            name,
            supportLabel: support,
            supportLabelUpper: support.toUpperCase(),
            lookFor: lookForLabel(sku, line.form),
            pillColor,
            pillType,
            dosage: dosageLabel(),
            timingLabel: TIMING_SLOT_USER_LABELS[line.timingSlot],
            ingredients: sku ? ingredientDeclaration(sku) : line.supplement,
        };
    });

    const indexBySku = new Map(pickLines.map((line, i) => [line.skuCode, i + 1]));

    const scheduleSlots: BoxInsertScheduleSlot[] = TIMING_SLOT_ORDER.map(({ id }) => {
        const inSlot = pickLines.filter((line) => line.timingSlot === id);
        if (inSlot.length === 0) return null;

        const rows: BoxInsertScheduleRow[] = inSlot.map((line) => {
            const sku = master[line.skuCode];
            const { name, support } = splitSkuDisplay(sku, line.supplement);
            return {
                index: indexBySku.get(line.skuCode) ?? 0,
                name,
                supportLabel: support,
                lookFor: lookForLabel(sku, line.form),
                dosage: dosageLabel(),
            };
        });

        return { slotLabel: slotHeaderLabel(id), rows };
    }).filter((slot): slot is BoxInsertScheduleSlot => slot != null);

    const allergenRaw = buildAllergenAdvisory(resolved);
    const allergenAdvisory = allergenRaw.replace(/\.$/, '');

    return {
        customerName: input.customerName,
        orderId: input.orderId,
        orderDateLabel: formatOrderDateLabel(input.orderDate),
        supplementCount: supplements.length,
        scheduleSlotCount: scheduleSlots.length,
        scheduleSlots,
        supplements,
        additives: DEFAULT_ADDITIVES,
        allergenAdvisory,
    };
}

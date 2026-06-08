import { enrichStackItem } from '@/lib/stack-generation/enrichStackSkuServer';
import { kitDurationLabel } from '@/lib/pricing/stackKitQuantity';
import {
    stackItemsToPickLines,
    TIMING_SLOT_ORDER,
    summaryDurationDays,
    totalPickUnits,
    type OpsStackItem,
    type PickLineItem,
    type TimingSlotId,
} from '@/lib/ops/skuOpsMeta';

export interface PickSheetData {
    uvOrderId: string;
    customerName: string;
    planMonth: string;
    printDate: string;
    totalSkusLabel: string;
    pickLines: PickLineItem[];
    totalUnits: number;
    sachetSlots: { slotLabel: string; lines: string[] }[];
}

function formatPrintDate(d: Date): string {
    return d.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
}

export function buildPickSheetData(input: {
    uvOrderId: string;
    customerName: string;
    planMonth: string;
    mandatory: OpsStackItem[];
    optional: OpsStackItem[];
    printDate?: Date;
}): PickSheetData | null {
    const pickLines = stackItemsToPickLines(input.mandatory, input.optional);
    if (pickLines.length === 0) return null;

    const totalUnits = totalPickUnits(pickLines);
    const skuCount = pickLines.length;

    const bySlot = new Map<TimingSlotId, string[]>();
    for (const line of pickLines) {
        const list = bySlot.get(line.timingSlot) ?? [];
        list.push(line.sachetLine);
        bySlot.set(line.timingSlot, list);
    }

    const sachetSlots = TIMING_SLOT_ORDER.map(({ id, label }) => ({
        slotLabel: label,
        lines: bySlot.get(id) ?? [],
    }));

    return {
        uvOrderId: input.uvOrderId,
        customerName: input.customerName,
        planMonth: input.planMonth,
        printDate: formatPrintDate(input.printDate ?? new Date()),
        totalSkusLabel: `${skuCount} SKU${skuCount === 1 ? '' : 's'} · ${kitDurationLabel(pickLines.map((l) => l.protocolDays))}`,
        pickLines,
        totalUnits,
        sachetSlots,
    };
}

export interface SupplementSummaryRow {
    skuCode: string;
    name: string;
    form: string;
    dosage: string;
    timing: string;
    duration: string;
    tier: string;
    pickQty: number;
}

export function buildSupplementSummaryRows(
    mandatory: OpsStackItem[],
    optional: OpsStackItem[],
): SupplementSummaryRow[] {
    const pickLines = stackItemsToPickLines(mandatory, optional);
    const slotLabel = Object.fromEntries(
        TIMING_SLOT_ORDER.map((s) => [s.id, s.label]),
    ) as Record<TimingSlotId, string>;

    return pickLines.map((line) => {
        const raw = [...mandatory, ...optional].find(
            (i) =>
                String(i.skuCode ?? '') === line.skuCode ||
                String(i.name ?? '').toLowerCase().includes(line.supplement.toLowerCase().slice(0, 8)),
        );
        const enriched = raw ? enrichStackItem(raw) : null;
        return {
            skuCode: line.skuCode,
            name: line.supplement,
            form: line.form,
            dosage: enriched?.dosagePerDay ?? enriched?.dosage ?? `${line.dailyUnits}/day`,
            timing: enriched?.frequency ?? slotLabel[line.timingSlot] ?? line.timingSlot,
            duration: enriched ? `${summaryDurationDays(enriched)} days` : '30 days',
            tier: line.tier === 'mandatory' ? 'Core' : 'Optional',
            pickQty: line.qty,
        };
    });
}

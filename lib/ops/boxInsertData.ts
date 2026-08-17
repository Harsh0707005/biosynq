import { enrichStackItem } from '@/lib/stack-generation/enrichStackSkuServer';
import {
    stackItemsToPickLines,
    type OpsStackItem,
    type TimingSlotId,
} from '@/lib/ops/skuOpsMeta';
import { TIMING_SLOT_USER_LABELS } from '@/lib/ops/stickerSlotLabels';

const MORNING_SLOTS = new Set<TimingSlotId>([
    'EMPTY_STOMACH',
    'WITH_BREAKFAST',
    'DURING_WORKOUT',
    'POST_WORKOUT',
    'WITH_LUNCH',
]);

export interface BoxInsertRow {
    supplement: string;
    frequency: string;
}

export interface BoxInsertData {
    patientName: string;
    planMonth: string;
    morningRows: BoxInsertRow[];
    eveningRows: BoxInsertRow[];
}

function frequencyLabel(item: OpsStackItem, timingSlot: TimingSlotId): string {
    const enriched = enrichStackItem(item);
    const freq = enriched.frequency?.trim();
    if (freq) return freq;
    return TIMING_SLOT_USER_LABELS[timingSlot] ?? timingSlot;
}

export function buildBoxInsertData(input: {
    customerName: string;
    planMonth: string;
    mandatory: OpsStackItem[];
    optional: OpsStackItem[];
}): BoxInsertData | null {
    const pickLines = stackItemsToPickLines(input.mandatory, input.optional);
    if (pickLines.length === 0) return null;

    const allItems = [...input.mandatory, ...input.optional];
    const morningRows: BoxInsertRow[] = [];
    const eveningRows: BoxInsertRow[] = [];

    for (const line of pickLines) {
        const raw = allItems.find((i) => String(i.skuCode ?? '') === line.skuCode);
        const row: BoxInsertRow = {
            supplement: line.supplement,
            frequency: raw ? frequencyLabel(raw, line.timingSlot) : TIMING_SLOT_USER_LABELS[line.timingSlot],
        };
        if (MORNING_SLOTS.has(line.timingSlot)) {
            morningRows.push(row);
        } else {
            eveningRows.push(row);
        }
    }

    return {
        patientName: input.customerName,
        planMonth: input.planMonth,
        morningRows,
        eveningRows,
    };
}

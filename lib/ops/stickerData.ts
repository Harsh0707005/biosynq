import {
    pickSheetSupplementLabel,
    stackItemsToPickLines,
    type OpsStackItem,
    type TimingSlotId,
} from '@/lib/ops/skuOpsMeta';
import { timingSlotsForStickerBack } from '@/lib/ops/stickerSlotLabels';
import { stickerFormLabel } from '@/lib/ops/stickerSkuDisplay';
import { resolveSachetColorsViaLlm } from '@/lib/ops/llmSachetColors';
import type { PaidStackSnapshot } from '@/lib/ops/paidStackSnapshot';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import type { SkuEntry } from '@/lib/pricing/skuMasterTypes';
import { skuPickForm } from '@/lib/ops/skuOpsMeta';

export interface SachetFrontDay {
    dayNumber: number;
    message: string;
}

export interface SachetFrontData {
    patientId: string;
    firstName: string;
    kitDays: number;
    days: SachetFrontDay[];
}

export interface SachetBackSupplementLine {
    name: string;
    formLabel: string;
    colorLabel: string;
    subText?: string;
}

export interface SachetBackSlot {
    slotLabel: string;
    supplements: SachetBackSupplementLine[];
}

export interface SachetBackDay {
    dayNumber: number;
    slots: SachetBackSlot[];
}

export interface SachetBackData {
    patientId: string;
    kitDays: number;
    days: SachetBackDay[];
}

function firstName(fullName: string): string {
    const part = fullName.trim().split(/\s+/)[0];
    return part || 'there';
}

async function linesToBackSlots(
    mandatory: OpsStackItem[],
    optional: OpsStackItem[],
): Promise<SachetBackSlot[]> {
    const master = getSkuMaster();
    const pickLines = stackItemsToPickLines(mandatory, optional);
    const slotDefs = timingSlotsForStickerBack();

    const colorMap = await resolveSachetColorsViaLlm(pickLines.map((l) => l.skuCode));

    return slotDefs
        .map(({ id, label }) => {
            const inSlot = pickLines.filter((l) => l.timingSlot === id);
            if (inSlot.length === 0) return null;

            const supplements: SachetBackSupplementLine[] = inSlot.map((line) => {
                const skuEntry = master[line.skuCode] as SkuEntry | undefined;
                return {
                    name: line.supplement,
                    formLabel: skuEntry ? stickerFormLabel(skuEntry) : line.form,
                    colorLabel: colorMap[line.skuCode] ?? 'White',
                    subText: skuEntry?.subText || undefined,
                };
            });

            return { slotLabel: label, supplements };
        })
        .filter((s): s is SachetBackSlot => s != null);
}

export async function buildSachetBackData(
    snapshot: PaidStackSnapshot,
    patientId: string,
): Promise<SachetBackData> {
    const slots = await linesToBackSlots(snapshot.mandatory, snapshot.optional);
    const days: SachetBackDay[] = [];
    for (let d = 1; d <= snapshot.kitDays; d++) {
        days.push({ dayNumber: d, slots });
    }
    return {
        patientId,
        kitDays: snapshot.kitDays,
        days,
    };
}

export function buildSachetFrontData(input: {
    snapshot: PaidStackSnapshot;
    patientId: string;
    customerName: string;
    dayMessages: string[];
}): SachetFrontData {
    const kitDays = input.snapshot.kitDays;
    const days: SachetFrontDay[] = [];
    for (let d = 1; d <= kitDays; d++) {
        days.push({
            dayNumber: d,
            message:
                input.dayMessages[d - 1] ??
                input.dayMessages[input.dayMessages.length - 1] ??
                '',
        });
    }
    return {
        patientId: input.patientId,
        firstName: firstName(input.customerName),
        kitDays,
        days,
    };
}

export function stackSummaryForLlm(snapshot: PaidStackSnapshot): string {
    const master = getSkuMaster();
    const lines = stackItemsToPickLines(snapshot.mandatory, snapshot.optional);
    return lines
        .map((l) => {
            const sku = master[l.skuCode];
            const label = sku ? pickSheetSupplementLabel(sku, skuPickForm(sku)) : l.supplement;
            return `- ${label} (${l.sachetLine})`;
        })
        .join('\n');
}

import type { TimingSlotId } from '@/lib/ops/skuOpsMetaCore';
import { TIMING_SLOT_ORDER } from '@/lib/ops/skuOpsMetaCore';

/**
 * User-facing timing labels — must match the closed enum in stack/IPD LLM prompts:
 * Empty Stomach | After Breakfast | During Workout | After Workout | After Dinner | Before Bedtime
 */
export const TIMING_SLOT_USER_LABELS: Record<TimingSlotId, string> = {
    EMPTY_STOMACH: 'Empty Stomach',
    WITH_BREAKFAST: 'After Breakfast',
    DURING_WORKOUT: 'During Workout',
    POST_WORKOUT: 'After Workout',
    WITH_DINNER: 'After Dinner',
    BEDTIME: 'Before Bedtime',
    WITH_LUNCH: 'After Breakfast', // legacy stacks
};

export function timingSlotsForStickerBack(): { id: TimingSlotId; label: string }[] {
    return TIMING_SLOT_ORDER.map(({ id }) => ({
        id,
        label: TIMING_SLOT_USER_LABELS[id],
    }));
}

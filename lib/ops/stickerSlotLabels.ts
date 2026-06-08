import type { TimingSlotId } from '@/lib/ops/skuOpsMetaCore';
import { TIMING_SLOT_ORDER } from '@/lib/ops/skuOpsMetaCore';

/** User-facing timing labels for sachet backs (same slots as pick sheet). */
export const TIMING_SLOT_USER_LABELS: Record<TimingSlotId, string> = {
    EMPTY_STOMACH: 'Morning Empty Stomach',
    WITH_BREAKFAST: 'With Breakfast',
    WITH_LUNCH: 'With Lunch',
    WITH_DINNER: 'With Dinner',
    BEDTIME: 'Just before sleeping',
    POST_WORKOUT: 'Post workout',
};

export function timingSlotsForStickerBack(): { id: TimingSlotId; label: string }[] {
    return TIMING_SLOT_ORDER.map(({ id }) => ({
        id,
        label: TIMING_SLOT_USER_LABELS[id],
    }));
}

import type { TimingSlotId } from '@/lib/ops/skuOpsMetaCore';
import { TIMING_SLOT_USER_LABELS } from '@/lib/ops/stickerSlotLabels';

/** Exact Meta template names (language: en, category: UTILITY). Do not recreate. */
export const MEDICINE_REMINDER_TEMPLATES = {
    /** Template 1 — day-1 opt-in */
    DAY1_OPTIN: 'user_day1_reminder_optin',
    /** Template 2 — timed slot reminder */
    SLOT_REMINDER: 'user_medicine_reminder',
    /** Template 3 — end-of-day adherence */
    DAY_END_ADHERENCE: 'user_day_end_adherence',
    /** Day 30 — Month 1 complete, dose reminders stop */
    MONTH1_COMPLETE: 'user_month1_complete',
} as const;

export const MEDICINE_REMINDER_TEMPLATE_LANGUAGE = 'en';

/** Quick-reply titles on Template 1 (must match Meta template buttons). */
export const OPTIN_BUTTON = {
    ENABLE: 'Enable Reminders',
    NOT_NOW: 'Not Now',
} as const;

/** Quick-reply titles on user_reminder_activate_optin (admin kit-delivered opt-in). */
export const REMINDER_ACTIVATE_OPTIN_BUTTON = {
    YES: 'Yes, Activate',
    NO: 'No, Thanks',
} as const;

/**
 * Fixed Template 3 quick-reply medicine labels (Meta only supports static buttons).
 * Button title → medicine key + representative SKU from ops master.
 */
export const ADHERENCE_MEDICINES = [
    { buttonTitle: 'Omega-3', medicineKey: 'omega_3', skuCode: 'UV-OMEGA3-E550_D350', displayName: 'Omega-3' },
    {
        buttonTitle: 'Magnesium Glycinate',
        medicineKey: 'magnesium_glycinate',
        skuCode: 'UV-MG-BIS-200MG',
        displayName: 'Magnesium Glycinate',
    },
    {
        buttonTitle: 'Vitamin D3',
        medicineKey: 'vitamin_d3',
        skuCode: 'UV-D3K2-2000IU_50MCG',
        displayName: 'Vitamin D3',
    },
    { buttonTitle: 'Zinc', medicineKey: 'zinc', skuCode: 'UV-ZINC-20MG', displayName: 'Zinc' },
    {
        buttonTitle: 'Ashwagandha',
        medicineKey: 'ashwagandha',
        skuCode: 'UV-ASHWA-600MG',
        displayName: 'Ashwagandha',
    },
    {
        buttonTitle: 'Probiotic',
        medicineKey: 'probiotic',
        skuCode: 'UV-PRO-LR5_LP5_BL5_BS1',
        displayName: 'Probiotic',
    },
] as const;

export type AdherenceMedicineKey = (typeof ADHERENCE_MEDICINES)[number]['medicineKey'];

export const ADHERENCE_MEDICINE_KEYS: AdherenceMedicineKey[] = ADHERENCE_MEDICINES.map((m) => m.medicineKey);

export function medicineByButtonTitle(title: string): (typeof ADHERENCE_MEDICINES)[number] | null {
    const t = title.trim().toLowerCase();
    return (
        ADHERENCE_MEDICINES.find(
            (m) =>
                m.buttonTitle.toLowerCase() === t ||
                m.displayName.toLowerCase() === t ||
                t.includes(m.buttonTitle.toLowerCase()) ||
                m.buttonTitle.toLowerCase().includes(t)
        ) ?? null
    );
}

export function medicineByKey(key: string): (typeof ADHERENCE_MEDICINES)[number] | null {
    return ADHERENCE_MEDICINES.find((m) => m.medicineKey === key) ?? null;
}

/** Fixed clock times (IST) for non-workout slots. */
export const FIXED_SLOT_TIMES_IST: Partial<Record<TimingSlotId, string>> = {
    EMPTY_STOMACH: '08:00',
    WITH_BREAKFAST: '10:00',
    WITH_DINNER: '21:00',
    BEDTIME: '22:00',
};

export const DAY_END_ADHERENCE_TIME_IST = '22:30';

/** Day-30 completion notice can go out from this IST time, then catch up later that day. */
export const MONTH1_COMPLETE_NOTICE_FROM_IST = '09:00';

/**
 * After Workout is scheduled from the user's workout time + this offset (minutes).
 * During Workout fires at the stated workout time; After Workout follows shortly after
 * so both Template 2 sends don't collide in the same minute.
 */
export const AFTER_WORKOUT_OFFSET_MINUTES = 30;

/** Slots that require User.workoutTime. */
export const WORKOUT_DEPENDENT_SLOTS: TimingSlotId[] = ['DURING_WORKOUT', 'POST_WORKOUT'];

export type ReminderSlot = {
    slotId: TimingSlotId;
    /** Template {{2}} — user-facing label from stickerSlotLabels */
    slotLabel: string;
    /** IST HH:MM, or null when derived from User.workoutTime */
    fixedTimeIst: string | null;
    usesWorkoutTime: boolean;
};

export const REMINDER_SLOTS: ReminderSlot[] = [
    {
        slotId: 'EMPTY_STOMACH',
        slotLabel: TIMING_SLOT_USER_LABELS.EMPTY_STOMACH,
        fixedTimeIst: FIXED_SLOT_TIMES_IST.EMPTY_STOMACH!,
        usesWorkoutTime: false,
    },
    {
        slotId: 'WITH_BREAKFAST',
        slotLabel: TIMING_SLOT_USER_LABELS.WITH_BREAKFAST,
        fixedTimeIst: FIXED_SLOT_TIMES_IST.WITH_BREAKFAST!,
        usesWorkoutTime: false,
    },
    {
        slotId: 'DURING_WORKOUT',
        slotLabel: TIMING_SLOT_USER_LABELS.DURING_WORKOUT,
        fixedTimeIst: null,
        usesWorkoutTime: true,
    },
    {
        slotId: 'POST_WORKOUT',
        slotLabel: TIMING_SLOT_USER_LABELS.POST_WORKOUT,
        fixedTimeIst: null,
        usesWorkoutTime: true,
    },
    {
        slotId: 'WITH_DINNER',
        slotLabel: TIMING_SLOT_USER_LABELS.WITH_DINNER,
        fixedTimeIst: FIXED_SLOT_TIMES_IST.WITH_DINNER!,
        usesWorkoutTime: false,
    },
    {
        slotId: 'BEDTIME',
        slotLabel: TIMING_SLOT_USER_LABELS.BEDTIME,
        fixedTimeIst: FIXED_SLOT_TIMES_IST.BEDTIME!,
        usesWorkoutTime: false,
    },
];

export function firstNameFromFullName(name: string | null | undefined): string {
    const n = (name ?? '').trim();
    if (!n) return 'there';
    return (n.split(/\s+/)[0] || n).trim() || 'there';
}

/** Conversation context flag while collecting workout time after opt-in. */
export const CTX_AWAITING_WORKOUT_TIME = 'awaitingWorkoutTime';

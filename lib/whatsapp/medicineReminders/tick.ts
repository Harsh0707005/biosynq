import { logAppError } from '@/lib/logging/appErrorLog';
import { finalizePendingAdherenceDefaults } from '@/lib/whatsapp/medicineReminders/adherence';

/**
 * Rolls forward any adherence replies still pending from earlier days. Nothing is sent to anyone:
 * the timed WhatsApp medicine reminders were retired, this is only the record keeping.
 */
export async function runMedicineRemindersTick(
    now: Date = new Date()
): Promise<{ processed: number; actions: string[] }> {
    const actions: string[] = [];
    try {
        const finalized = await finalizePendingAdherenceDefaults(now);
        if (finalized > 0) actions.push(`finalize_defaults:${finalized}`);
    } catch (err) {
        logAppError('whatsapp.medicineReminders.tick.finalize', err);
    }
    return { processed: 0, actions };
}

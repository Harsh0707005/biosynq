import { runMonth1EndingTick } from '@/lib/whatsapp/journey/month1EndingTick';
import { runMedicineRemindersTick } from '@/lib/whatsapp/medicineReminders/tick';

/**
 * Time-based housekeeping, called from POST /api/admin/whatsapp/automation/run-tick (manual/admin)
 * and POST /api/internal/whatsapp-tick (system cron). It sends no WhatsApp templates: the automated
 * journey messages were retired. It still emails admins when a Month 1 tracker is about to end and
 * rolls forward pending adherence records.
 */
export async function runWhatsAppAutomationTick(): Promise<{
    month1Ending: { processed: number; actions: string[] };
    medicineReminders: { processed: number; actions: string[] };
}> {
    const month1Ending = await runMonth1EndingTick();
    const medicineReminders = await runMedicineRemindersTick();
    return { month1Ending, medicineReminders };
}

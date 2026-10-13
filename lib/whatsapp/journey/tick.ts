import { runMonth1EndingTick } from '@/lib/whatsapp/journey/month1EndingTick';
import { runBloodTestReminders } from '@/lib/whatsapp/journey/bloodTestReminder';
import { runMedicineRemindersTick } from '@/lib/whatsapp/medicineReminders/tick';
import { runRecalibrationTick } from '@/lib/recalibration/tick';

/**
 * Time-based work, called from POST /api/admin/whatsapp/automation/run-tick (manual/admin)
 * and POST /api/internal/whatsapp-tick (system cron). The only WhatsApp template it sends is the
 * evening-before blood test reminder and the day-21 invite to the next month's check-in; the other automated journey messages were retired. It also emails admins when a Month 1 tracker is about to end and
 * rolls forward pending adherence records.
 */
export async function runWhatsAppAutomationTick(): Promise<{
    bloodTestReminders: { processed: number; actions: string[] };
    month1Ending: { processed: number; actions: string[] };
    medicineReminders: { processed: number; actions: string[] };
    recalibration: Awaited<ReturnType<typeof runRecalibrationTick>>;
}> {
    const bloodTestReminders = await runBloodTestReminders();
    const month1Ending = await runMonth1EndingTick();
    const medicineReminders = await runMedicineRemindersTick();
    const recalibration = await runRecalibrationTick();
    return { bloodTestReminders, month1Ending, medicineReminders, recalibration };
}

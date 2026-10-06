import { runPhase1Triggers } from '@/lib/whatsapp/journey/triggers/phase1';
import { runFoundersFollowUpTrigger } from '@/lib/whatsapp/journey/triggers/foundersFollowUp';
import { runPhase2Tick } from '@/lib/whatsapp/journey/phase2Tick';
import { runPhase3Tick } from '@/lib/whatsapp/journey/phase3Tick';
import { runMonth1EndingTick } from '@/lib/whatsapp/journey/month1EndingTick';
import { runMedicineRemindersTick } from '@/lib/whatsapp/medicineReminders/tick';
import { runPart2ReminderSweep } from '@/lib/whatsapp/journey/part2Reminder';

/**
 * Evaluates every due time-based journey trigger across all phases (lead nudges, booking/blood-work
 * reminders, plan-ready/payment follow-ups, Month 1 tracker ending admin alerts, medicine reminders).
 * Called from POST /api/admin/whatsapp/automation/run-tick (manual/admin) and POST /api/internal/whatsapp-tick
 * (system cron — see scripts/cron.txt). All medicine reminder windows use Asia/Kolkata.
 */
export async function runWhatsAppAutomationTick(): Promise<{
    phase1: { processed: number };
    foundersFollowUp: { processed: number; actions: string[] };
    phase2: { processed: number; actions: string[] };
    phase3: { processed: number; actions: string[] };
    month1Ending: { processed: number; actions: string[] };
    medicineReminders: { processed: number; actions: string[] };
    part2Reminder: { processed: number; actions: string[] };
}> {
    const phase1 = await runPhase1Triggers();
    const foundersFollowUp = await runFoundersFollowUpTrigger();
    const phase2 = await runPhase2Tick();
    const phase3 = await runPhase3Tick();
    const month1Ending = await runMonth1EndingTick();
    const medicineReminders = await runMedicineRemindersTick();
    // Off unless PART2_REMINDER_ENABLED=true; see lib/whatsapp/journey/part2Reminder.ts.
    const part2Reminder = await runPart2ReminderSweep();
    return { phase1, foundersFollowUp, phase2, phase3, month1Ending, medicineReminders, part2Reminder };
}

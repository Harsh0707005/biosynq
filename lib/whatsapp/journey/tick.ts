import { runPhase1Triggers } from '@/lib/whatsapp/journey/triggers/phase1';
import { runFoundersFollowUpTrigger } from '@/lib/whatsapp/journey/triggers/foundersFollowUp';
import { runPhase2Tick } from '@/lib/whatsapp/journey/phase2Tick';
import { runPhase3Tick } from '@/lib/whatsapp/journey/phase3Tick';

/**
 * Evaluates every due time-based journey trigger across all phases (lead nudges, booking/blood-work
 * reminders, plan-ready/payment follow-ups). Called from POST /api/admin/whatsapp/automation/run-tick
 * (manual/admin) and POST /api/internal/whatsapp-tick (system cron — see scripts/crontab-uveraa-db-backup.example).
 */
export async function runWhatsAppAutomationTick(): Promise<{
    phase1: { processed: number };
    foundersFollowUp: { processed: number; actions: string[] };
    phase2: { processed: number; actions: string[] };
    phase3: { processed: number; actions: string[] };
}> {
    const phase1 = await runPhase1Triggers();
    const foundersFollowUp = await runFoundersFollowUpTrigger();
    const phase2 = await runPhase2Tick();
    const phase3 = await runPhase3Tick();
    return { phase1, foundersFollowUp, phase2, phase3 };
}

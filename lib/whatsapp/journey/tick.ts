import { runPhase1Triggers } from '@/lib/whatsapp/journey/triggers/phase1';

/**
 * Evaluates every due time-based journey trigger. Currently Phase 1 only — Phases 2-5
 * are a separate build. Not wired to a real cron yet; call this manually (or from any
 * scheduler later) via POST /api/admin/whatsapp/automation/run-tick.
 */
export async function runWhatsAppAutomationTick(): Promise<{ phase1: { processed: number } }> {
    const phase1 = await runPhase1Triggers();
    return { phase1 };
}

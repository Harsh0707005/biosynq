import { NextRequest, NextResponse } from 'next/server';
import { runWhatsAppAutomationTick } from '@/lib/whatsapp/journey/tick';

// Internal API only — called from system cron via localhost.
// Should not be exposed publicly (firewall / reverse proxy should block external access to /api/internal/*).
export async function POST(_req: NextRequest) {
    const result = await runWhatsAppAutomationTick();

    console.log(
        `[WhatsAppTick] phase1=${result.phase1.processed} processed | ` +
        `foundersFollowUp=${result.foundersFollowUp.processed} processed, actions=${result.foundersFollowUp.actions.length} | ` +
        `phase2=${result.phase2.processed} processed, actions=${result.phase2.actions.length} | ` +
        `phase3=${result.phase3.processed} processed, actions=${result.phase3.actions.length} | ` +
        `month1Ending=${result.month1Ending.processed} processed, actions=${result.month1Ending.actions.length} | ` +
        `medicineReminders=${result.medicineReminders.processed} processed, actions=${result.medicineReminders.actions.length}`,
    );

    return NextResponse.json(result);
}

import { NextRequest, NextResponse } from 'next/server';
import { runWhatsAppAutomationTick } from '@/lib/whatsapp/journey/tick';

// Internal API only — called from system cron via localhost.
// Should not be exposed publicly (firewall / reverse proxy should block external access to /api/internal/*).
export async function POST(_req: NextRequest) {
    const result = await runWhatsAppAutomationTick();

    console.log(
        `[WhatsAppTick] bloodTestReminders=${result.bloodTestReminders.actions.length} sent | month1Ending=${result.month1Ending.processed} processed, actions=${result.month1Ending.actions.length} | recalibration invites=${result.recalibration.invites.actions.length} retries=${result.recalibration.retries.actions.length} | part2Invites=${result.part2Invites.actions.length} | paymentsConfirmed=${result.payments.confirmed.length}/${result.payments.checked}`,
    );

    return NextResponse.json(result);
}

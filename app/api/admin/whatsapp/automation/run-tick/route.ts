import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { runWhatsAppAutomationTick } from '@/lib/whatsapp/journey/tick';

/**
 * Manually-triggered for now — runs every due Phase 1 journey trigger (T1/T2/R-A/R-B/R-C).
 * Wire this up to a real scheduler later; until then, hit it by hand or from any external cron.
 */
export async function POST() {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const result = await runWhatsAppAutomationTick();
    return NextResponse.json({ success: true, ...result });
}

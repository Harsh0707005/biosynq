import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { runWhatsAppAutomationTick } from '@/lib/whatsapp/journey/tick';

/**
 * Manually-triggered for now — runs the time-based housekeeping tick (no WhatsApp templates are sent).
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

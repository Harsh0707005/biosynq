/**
 * A scheduled send that fails (a template not yet approved, say) is not tried again for a while.
 * Without this, every 15-minute tick re-sent to everyone who was still due, thousands of failed
 * attempts for one missing template.
 */
import { lastAutomationEventAt, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';

const COOLDOWN_MS = 6 * 60 * 60 * 1000;

export async function inFailureCooldown(conversationId: string, eventKey: string): Promise<boolean> {
    const last = await lastAutomationEventAt(conversationId, `${eventKey}:failed`);
    return Boolean(last && Date.now() - last.getTime() < COOLDOWN_MS);
}

export async function recordSendFailure(conversationId: string, eventKey: string): Promise<void> {
    await recordAutomationEvent(conversationId, `${eventKey}:failed`);
}

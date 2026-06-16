import { prisma } from '@/lib/prisma/db';
import { normalizePhoneToE164 } from '@/lib/whatsapp/phone';
import { sendWhatsAppTextMessage } from '@/lib/whatsapp/sendWhatsapp';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { evaluateIncomingMessage } from '@/lib/whatsapp/journey/keywordEngine';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { createInboxItem } from '@/lib/whatsapp/journey/inbox';
import { sendT2, sendFaqReplyText } from '@/lib/whatsapp/journey/phase1Messages';
import { resolveConversationName } from '@/lib/whatsapp/journey/resolveName';

export interface IncomingWhatsappMessage {
    from: string;
    text?: string;
    messageId?: string;
    interactiveReplyId?: string;
    interactiveReplyTitle?: string;
    messageType?: string;
    mediaId?: string;
    mediaUrl?: string;
    mediaCaption?: string;
    mediaMimeType?: string;
}

const extractText = (incoming: IncomingWhatsappMessage): string =>
    (incoming.text?.trim() || incoming.interactiveReplyTitle?.trim() || '');

const titleMatches = (incoming: IncomingWhatsappMessage, expected: string): boolean =>
    (incoming.interactiveReplyTitle ?? '').trim().toLowerCase() === expected.toLowerCase();

/**
 * Known Phase 1 button-tap payloads (matched on the visible button title, since the actual
 * Meta-side payload/id format depends on how each template's quick-reply button was
 * configured when created — title matching is the most portable option without inspecting
 * the live templates).
 */
async function handleKnownButtonTap(incoming: IncomingWhatsappMessage, conversationId: string, waPhoneNumber: string): Promise<boolean> {
    if (titleMatches(incoming, 'Know more')) {
        // T1 CTA tap -> fire T2 immediately, regardless of the Day-2 fallback timer.
        await recordAutomationEvent(conversationId, 'cta_t1_know_more_tapped');
        if (!(await hasAutomationEventFired(conversationId, 't2_sent'))) {
            const name = await resolveConversationName(conversationId, waPhoneNumber);
            await sendT2(conversationId, waPhoneNumber, name);
        }
        return true;
    }

    if (titleMatches(incoming, 'Arrange a callback')) {
        // R-A CTA 1 -> human callback, normal priority (not a medical escalation).
        await createInboxItem({ conversationId, reason: 'ra_callback_requested', priority: 'NORMAL' });
        return true;
    }

    if (titleMatches(incoming, 'Want to Know More')) {
        // R-C CTA 2 -> fires the FAQ-2 ("how does it work") reply automatically.
        const faq2 = await prisma.whatsAppFaqRule.findUnique({ where: { key: 'faq_2_how_it_works' } });
        if (faq2) {
            await sendFaqReplyText(waPhoneNumber, faq2.replyText);
            await recordAutomationEvent(conversationId, faq2.groupKey ?? faq2.key);
        }
        return true;
    }

    return false;
}

export async function handleInboundJourneyMessage(incoming: IncomingWhatsappMessage): Promise<void> {
    const waPhoneNumber = normalizePhoneToE164(incoming.from) || `+${incoming.from.replace(/\D/g, '')}`;
    if (!waPhoneNumber || waPhoneNumber === '+') return;

    const { id: conversationId } = await getOrCreateConversationByPhone(waPhoneNumber);

    const conversation = await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: { lastInboundAt: new Date() },
        select: { phase: true },
    });

    if (incoming.interactiveReplyId || incoming.interactiveReplyTitle) {
        const handled = await handleKnownButtonTap(incoming, conversationId, waPhoneNumber);
        if (handled) return;
    }

    const text = extractText(incoming);
    const hasMedia = Boolean(incoming.mediaId || incoming.mediaUrl);

    if (!text) {
        if (hasMedia) {
            // The new deterministic flow has no WhatsApp-side file upload step (blood report
            // upload is web-only per spec Part 3.2) — route straight to a human.
            await createInboxItem({ conversationId, reason: 'media_received', priority: 'NORMAL' });
        }
        return;
    }

    const result = await evaluateIncomingMessage({ conversationId, phase: conversation.phase, text });

    if (!result.matched) {
        await createInboxItem({ conversationId, reason: 'no_keyword_match', priority: 'NORMAL' });
        return;
    }

    const { rule } = result;
    await sendWhatsAppTextMessage(waPhoneNumber, rule.replyText);

    if (rule.escalationPriority && !rule.noHumanFlag) {
        await createInboxItem({
            conversationId,
            reason: rule.key,
            priority: rule.escalationPriority as 'HIGH' | 'NORMAL',
            slaMinutes: rule.escalationSlaMinutes,
        });
    }
}

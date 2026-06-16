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

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:${tag}]`, JSON.stringify(data ?? {}, null, 2));

const extractText = (incoming: IncomingWhatsappMessage): string =>
    (incoming.text?.trim() || incoming.interactiveReplyTitle?.trim() || '');

// Title-based button matching — case-insensitive, checks if the actual title CONTAINS
// the expected phrase. More robust than exact equality since live Meta templates may have
// slightly different text from what the spec says (e.g. "Know benefits and offers" vs "Know more").
const titleContains = (incoming: IncomingWhatsappMessage, phrase: string): boolean =>
    (incoming.interactiveReplyTitle ?? '').trim().toLowerCase().includes(phrase.toLowerCase());

// ID-based matching for when button payloads carry a structured id.
const idContains = (incoming: IncomingWhatsappMessage, phrase: string): boolean =>
    (incoming.interactiveReplyId ?? '').trim().toLowerCase().includes(phrase.toLowerCase());

async function handleKnownButtonTap(
    incoming: IncomingWhatsappMessage,
    conversationId: string,
    waPhoneNumber: string
): Promise<boolean> {
    const title = incoming.interactiveReplyTitle ?? '';
    const id = incoming.interactiveReplyId ?? '';

    log('button_tap', { conversationId, title, id });

    // T1 CTA — spec says "Know more", live template may say "Know benefits and offers" or similar.
    // Match on title containing "know" (broad enough to catch both) or id containing known patterns.
    if (titleContains(incoming, 'know') || idContains(incoming, 'know')) {
        log('button_matched', { conversationId, button: 'T1_CTA', title, id });
        await recordAutomationEvent(conversationId, 'cta_t1_know_more_tapped');
        if (!(await hasAutomationEventFired(conversationId, 't2_sent'))) {
            const name = await resolveConversationName(conversationId, waPhoneNumber);
            log('sending_t2', { conversationId, waPhoneNumber, name });
            await sendT2(conversationId, waPhoneNumber, name);
        } else {
            log('t2_already_sent', { conversationId });
        }
        return true;
    }

    // R-A CTA 1 — "Arrange a callback"
    if (titleContains(incoming, 'callback') || titleContains(incoming, 'arrange') || idContains(incoming, 'callback')) {
        log('button_matched', { conversationId, button: 'RA_CALLBACK', title, id });
        await createInboxItem({ conversationId, reason: 'ra_callback_requested', priority: 'NORMAL' });
        return true;
    }

    // R-C CTA 2 — "Want to Know More"
    if (titleContains(incoming, 'want to know') || idContains(incoming, 'know_more')) {
        log('button_matched', { conversationId, button: 'RC_WANT_TO_KNOW', title, id });
        const faq2 = await prisma.whatsAppFaqRule.findUnique({ where: { key: 'faq_2_how_it_works' } });
        if (faq2) {
            await sendFaqReplyText(waPhoneNumber, faq2.replyText);
            await recordAutomationEvent(conversationId, faq2.groupKey ?? faq2.key);
        }
        return true;
    }

    log('button_unrecognized', { conversationId, title, id });
    return false;
}

export async function handleInboundJourneyMessage(incoming: IncomingWhatsappMessage): Promise<void> {
    const waPhoneNumber = normalizePhoneToE164(incoming.from) || `+${incoming.from.replace(/\D/g, '')}`;
    if (!waPhoneNumber || waPhoneNumber === '+') return;

    log('incoming', {
        from: incoming.from,
        waPhoneNumber,
        messageType: incoming.messageType,
        text: incoming.text,
        interactiveReplyId: incoming.interactiveReplyId,
        interactiveReplyTitle: incoming.interactiveReplyTitle,
        messageId: incoming.messageId,
        hasMedia: Boolean(incoming.mediaId),
    });

    const { id: conversationId } = await getOrCreateConversationByPhone(waPhoneNumber);
    log('conversation', { conversationId, waPhoneNumber });

    const conversation = await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: { lastInboundAt: new Date() },
        select: { phase: true },
    });

    log('phase', { conversationId, phase: conversation.phase });

    // Button taps — handled before free-text scanning.
    if (incoming.interactiveReplyId || incoming.interactiveReplyTitle) {
        const handled = await handleKnownButtonTap(incoming, conversationId, waPhoneNumber);
        if (handled) return;
        // Unrecognized button tap — fall through to keyword scanning using the button title as text.
    }

    const text = extractText(incoming);
    const hasMedia = Boolean(incoming.mediaId || incoming.mediaUrl);

    if (!text) {
        if (hasMedia) {
            log('media_received', { conversationId, mediaId: incoming.mediaId });
            await createInboxItem({ conversationId, reason: 'media_received', priority: 'NORMAL' });
        } else {
            log('empty_message', { conversationId });
        }
        return;
    }

    log('keyword_scan', { conversationId, text });
    const result = await evaluateIncomingMessage({ conversationId, phase: conversation.phase, text });

    if (!result.matched) {
        log('no_match', { conversationId, text });
        await createInboxItem({ conversationId, reason: 'no_keyword_match', priority: 'NORMAL' });
        return;
    }

    const { rule } = result;
    log('rule_matched', { conversationId, ruleKey: rule.key, category: rule.category, escalationPriority: rule.escalationPriority });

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

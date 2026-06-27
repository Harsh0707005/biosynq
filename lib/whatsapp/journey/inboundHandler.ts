import { prisma } from '@/lib/prisma/db';
import { normalizePhoneToE164, buildPhoneCandidates } from '@/lib/whatsapp/phone';
import { sendWhatsAppTextMessage, sendWhatsAppReplyButtons, sendWhatsAppCtaUrlMessage } from '@/lib/whatsapp/sendWhatsapp';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { evaluateIncomingMessage } from '@/lib/whatsapp/journey/keywordEngine';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { createInboxItem } from '@/lib/whatsapp/journey/inbox';
import { sendT2, sendFaqReplyText } from '@/lib/whatsapp/journey/phase1Messages';
import { resolveConversationName } from '@/lib/whatsapp/journey/resolveName';
import { normalizeBookingField } from '@/lib/whatsapp/journey/bookingNormalizer';
import { generateMagicLink } from '@/lib/whatsapp/journey/magicLink';

export interface IncomingWhatsappMessage {
    from: string;
    senderName?: string;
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
        // TODO: restore the hasAutomationEventFired guard after testing
        const name = await resolveConversationName(conversationId, waPhoneNumber);
        log('sending_t2', { conversationId, waPhoneNumber, name });
        await sendT2(conversationId, waPhoneNumber, name);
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

    // T3 CTA — "Schedule Blood Test"
    if (titleContains(incoming, 'schedule') || titleContains(incoming, 'blood test') || idContains(incoming, 'schedule_blood_test')) {
        log('button_matched', { conversationId, button: 'T3_SCHEDULE_BLOOD_TEST', title, id });
        await recordAutomationEvent(conversationId, 'schedule_blood_test_tapped');
        await startBookingFlow(conversationId, waPhoneNumber);
        return true;
    }

    log('button_unrecognized', { conversationId, title, id });
    return false;
}

type BookingContext = {
    bookingStep?: 'address' | 'date' | 'time';
    bookingAddress?: string;
    bookingDate?: string;
    bookingTime?: string;
};

const START_QUESTIONNAIRE_BODY =
    `Here's what founding cohort members get:

🩸 Blood work — ₹1,000 (powered by Thyrocare, NABL certified)
🎁 100% redeemable when you start your plan
💊 10% discount on supplement subscription
👩‍⚕️ Dietitian + clinical team
📦 Curated Uveraa welcome kit
Offer Valid till June 2026 only*

30-Day Supplement package, personalised to your blood work, delivered to your doorstep

Step 1: A 5-minute questionnaire to help us understand your body better. Then you upload or schedule for blood work.`;

async function handleStartQuestionnaire(conversationId: string, waPhoneNumber: string): Promise<void> {
    const token = await generateMagicLink(waPhoneNumber, conversationId);
    log('start_questionnaire_link', { conversationId, token });
    const base = (process.env.NEXTAUTH_URL ?? 'https://uveraa.com').replace(/\/$/, '');
    await sendWhatsAppCtaUrlMessage(waPhoneNumber, {
        bodyText: START_QUESTIONNAIRE_BODY,
        ctaText: 'Start Questionnaire',
        ctaUrl: `${base}/api/auth/whatsapp-link/${token}`,
    });
}

async function startBookingFlow(conversationId: string, waPhoneNumber: string): Promise<void> {
    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: { context: { bookingStep: 'address' } },
    });
    await sendWhatsAppTextMessage(
        waPhoneNumber,
        'Please share your complete address for at-home sample collection. (Include flat/house no., street, area, city, and pincode)'
    );
    log('booking_flow_started', { conversationId, step: 'address' });
}

async function handleBookingStep(
    conversationId: string,
    waPhoneNumber: string,
    text: string,
    ctx: BookingContext
): Promise<boolean> {
    const step = ctx.bookingStep;
    if (!step) return false;

    if (step === 'address') {
        const result = await normalizeBookingField('address', text);
        if (!result.valid) {
            await sendWhatsAppTextMessage(waPhoneNumber, result.hint);
            log('booking_validation_failed', { conversationId, step, input: text, hint: result.hint });
            return true;
        }
        const updatedCtx: BookingContext = { ...ctx, bookingAddress: result.normalized, bookingStep: 'date' };
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: { context: updatedCtx as any },
        });
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            'Got it! 📍\n\nWhat date works for sample collection? (e.g. 20 June, tomorrow)'
        );
        log('booking_step_done', { conversationId, step: 'address', normalized: result.normalized, next: 'date' });
        return true;
    }

    if (step === 'date') {
        const result = await normalizeBookingField('date', text);
        if (!result.valid) {
            await sendWhatsAppTextMessage(waPhoneNumber, result.hint);
            log('booking_validation_failed', { conversationId, step, input: text, hint: result.hint });
            return true;
        }
        const updatedCtx: BookingContext = { ...ctx, bookingDate: result.normalized, bookingStep: 'time' };
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: { context: updatedCtx as any },
        });
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            'Perfect! 📅\n\nWhat time would you prefer for the collection? (e.g. 8 AM, 10:30 AM)'
        );
        log('booking_step_done', { conversationId, step: 'date', normalized: result.normalized, next: 'time' });
        return true;
    }

    if (step === 'time') {
        const result = await normalizeBookingField('time', text);
        if (!result.valid) {
            await sendWhatsAppTextMessage(waPhoneNumber, result.hint);
            log('booking_validation_failed', { conversationId, step, input: text, hint: result.hint });
            return true;
        }
        const updatedCtx: BookingContext = { ...ctx, bookingTime: result.normalized, bookingStep: undefined };
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: { context: updatedCtx as any },
        });

        const summary =
            `✅ Booking request received!\n\n` +
            `📍 Address: ${ctx.bookingAddress}\n` +
            `📅 Date: ${ctx.bookingDate}\n` +
            `🕐 Time: ${result.normalized}\n\n` +
            `Our team will confirm your slot shortly.`;

        await sendWhatsAppTextMessage(waPhoneNumber, summary);

        // Create a BloodReport record so it appears in the admin blood-tests panel.
        try {
            const conv = await prisma.whatsAppConversation.findUnique({
                where: { id: conversationId },
                select: { userId: true, waPhoneNumber: true },
            });
            let userId = conv?.userId ?? null;
            if (!userId) {
                const phone = conv?.waPhoneNumber ?? waPhoneNumber;
                const candidates = buildPhoneCandidates(phone);
                const user = await prisma.user.findFirst({
                    where: { OR: [{ phoneNumber: { in: candidates } }, { whatsappNumber: { in: candidates } }] },
                    select: { id: true },
                });
                userId = user?.id ?? null;
            }
            if (userId) {
                await prisma.bloodReport.create({
                    data: {
                        userId,
                        reportType: 'thyrocare',
                        status: 'pending',
                        notes: `WhatsApp booking\nAddress: ${ctx.bookingAddress}\nRequested date: ${ctx.bookingDate}\nRequested time: ${result.normalized}`,
                        collectionAddress: ctx.bookingAddress ?? null,
                        requestedDate: ctx.bookingDate ?? null,
                        requestedTime: result.normalized ?? null,
                    },
                });
                log('blood_report_created', { conversationId, userId });
            } else {
                log('blood_report_skipped_no_user', { conversationId });
            }
        } catch (err) {
            log('blood_report_create_error', { conversationId, error: String(err) });
        }

        await createInboxItem({
            conversationId,
            reason: 'blood_test_booking_requested',
            priority: 'HIGH',
            slaMinutes: 120,
        });

        await recordAutomationEvent(conversationId, 'blood_test_booking_requested');
        log('booking_complete', { conversationId, address: ctx.bookingAddress, date: ctx.bookingDate, time: result.normalized });
        return true;
    }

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
        select: { phase: true, context: true },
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

    // Booking flow — takes priority over keyword engine when a booking step is active.
    const bookingCtx = (conversation.context ?? {}) as BookingContext;
    if (bookingCtx.bookingStep) {
        log('booking_step_active', { conversationId, step: bookingCtx.bookingStep, text });
        const handled = await handleBookingStep(conversationId, waPhoneNumber, text, bookingCtx);
        if (handled) return;
    }

    // "Start Questionnaire" — generate a fresh one-time link and send it.
    if (text.toLowerCase().trim() === 'start questionnaire') {
        log('start_questionnaire', { conversationId, waPhoneNumber });
        await handleStartQuestionnaire(conversationId, waPhoneNumber);
        return;
    }

    log('keyword_scan', { conversationId, text });
    const result = await evaluateIncomingMessage({ conversationId, text });

    if (!result.matched) {
        log('no_match', { conversationId, text });
        await Promise.all([
            sendWhatsAppTextMessage(
                waPhoneNumber,
                "Got your message! 👋 Our team has been notified and will get back to you shortly."
            ),
            createInboxItem({ conversationId, reason: 'no_keyword_match', priority: 'HIGH' }),
        ]);
        return;
    }

    const { rule } = result;
    log('rule_matched', { conversationId, ruleKey: rule.key, category: rule.category, escalationPriority: rule.escalationPriority });

    const qrButtons = (Array.isArray(rule.quickReplyButtons) ? rule.quickReplyButtons : [])
        .filter((b): b is { title: string } => typeof (b as { title?: unknown })?.title === 'string')
        .slice(0, 3)
        .map((b) => ({ id: b.title.toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 256), title: b.title.slice(0, 20) }));

    if (qrButtons.length > 0) {
        await sendWhatsAppReplyButtons(waPhoneNumber, rule.replyText, qrButtons);
    } else {
        await sendWhatsAppTextMessage(waPhoneNumber, rule.replyText);
    }

    if (rule.category === 'ESCALATION' && !rule.noHumanFlag) {
        await createInboxItem({
            conversationId,
            reason: rule.key,
            priority: 'NORMAL',
        });
    }
}

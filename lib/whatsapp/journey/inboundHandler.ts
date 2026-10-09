import { Prisma } from '@prisma/client';
import { handleKitApproveTap } from '@/lib/whatsapp/journey/kitConfirmationMessages';
import { prisma } from '@/lib/prisma/db';
import { normalizePhoneToE164, buildPhoneCandidates } from '@/lib/whatsapp/phone';
import { sendWhatsAppTextMessage, sendWhatsAppReplyButtons } from '@/lib/whatsapp/sendWhatsapp';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { evaluateIncomingMessage } from '@/lib/whatsapp/journey/keywordEngine';
import { recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { createInboxItem, ensureOpenInboxItem } from '@/lib/whatsapp/journey/inbox';
import { normalizeBookingField } from '@/lib/whatsapp/journey/bookingNormalizer';
import { generateMagicLink } from '@/lib/whatsapp/journey/magicLink';
import {
    QR,
    AGENT_BUTTON_PREFIX,
    isGreeting,
    isKnowTest,
    greetingBody,
    GREETING_BUTTONS,
    KNOW_TEST_BODY,
    KNOW_TEST_PROMPT,
    YES_NO_BUTTONS,
    BOOKING_ADDRESS_PROMPT,
    BOOKING_DATETIME_PROMPT,
} from '@/lib/whatsapp/journey/quickReplies';
import { isAutomationPausedForConversation, wasLastOutboundFromAdminChat } from '@/lib/whatsapp/adminPresence';
import { isAdminChoiceButtonId } from '@/lib/whatsapp/adminChoice';
import {
    handleMedicineReminderButton,
    handleWorkoutTimeReply,
} from '@/lib/whatsapp/medicineReminders/inbound';
import {
    handleWithAiAgent,
    isAiAgentEnabled,
    isAiAgentAllowedPhone,
    GRACEFUL_FALLBACK,
} from '@/lib/whatsapp/aiAgent';
import {
    isBookingDateBlockedByNextDayCutoff,
    parseBookingDateToIstKey,
} from '@/lib/time/ist';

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
    mediaFilename?: string;
    isVoiceNote?: boolean;
    location?: {
        latitude: number;
        longitude: number;
        name?: string;
        address?: string;
    };
    contacts?: Array<{ name?: string; phones?: string[] }>;
    reactionEmoji?: string;
    reactionToMessageId?: string;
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
            await sendWhatsAppTextMessage(waPhoneNumber, faq2.replyText);
            await recordAutomationEvent(conversationId, faq2.groupKey ?? faq2.key);
        }
        return true;
    }

    // T3 / greeting CTA — "Know Test". Meta template buttons often send the title as the
    // payload id ("Know Test"), not our quick-reply id (uv_know_test). Always use the
    // canned panel breakdown + Yes/No scheduling prompt — never a DB FAQ that may be missing.
    if (
        titleContains(incoming, 'know test') ||
        idContains(incoming, 'know_test') ||
        isKnowTest(title) ||
        isKnowTest(id)
    ) {
        log('button_matched', { conversationId, button: 'T3_KNOW_TEST', title, id });
        await recordAutomationEvent(conversationId, 'cta_t3_know_test_tapped');
        await sendKnowTest(conversationId, waPhoneNumber);
        return true;
    }

    // T3 CTA 2 — "Schedule Blood Test" / "Book blood test"
    if (
        titleContains(incoming, 'schedule') ||
        titleContains(incoming, 'book blood') ||
        idContains(incoming, 'schedule_blood_test') ||
        id === QR.bookBlood
    ) {
        log('button_matched', { conversationId, button: 'T3_SCHEDULE_BLOOD_TEST', title, id });
        await recordAutomationEvent(conversationId, 'schedule_blood_test_tapped');
        await startBookingFromQuickReply(conversationId, waPhoneNumber);
        return true;
    }

    // A bare "Know more" tap used to reply with T2 here. That belonged to T1
    // (welcome_message_cohort_jun2026), which is retired, so such taps now fall through to the
    // keyword/FAQ engine using the button title as the query.
    log('button_unrecognized', { conversationId, title, id });
    return false;
}

type BookingContext = {
    bookingStep?: 'address' | 'date' | 'time' | 'datetime';
    bookingAddress?: string;
    bookingDate?: string;
    bookingTime?: string;
    /** ISO timestamp the flow was entered, so a stale step cannot capture the chat forever. */
    bookingStartedAt?: string;
    /** Consecutive unparseable replies at the current step. */
    bookingAttempts?: number;
};

/** A booking left half-finished stops intercepting messages after this long. */
const BOOKING_STEP_TTL_MS = 6 * 60 * 60 * 1000;
/** Unparseable replies tolerated at one step before the flow lets go. */
const MAX_BOOKING_ATTEMPTS = 2;

const BOOKING_CANCEL_RE =
    /^\s*(stop|cancel|no thanks|no|not now|later|nevermind|never mind|leave it|exit|quit|skip)\b/i;

/**
 * The booking steps run before the AI agent, so whatever they accept, the agent never sees.
 * A reply that is plainly not an answer to the question just asked (a greeting, a question,
 * a different request) must fall through instead of being re-prompted forever.
 */
function isNotAnAnswer(text: string): boolean {
    const t = text.trim();
    if (!t) return true;
    if (/^\s*(hi+|hey+|hello+|yo|namaste|good\s+(morning|afternoon|evening))\b[\s!.?]*$/i.test(t)) return true;
    if (t.endsWith('?')) return true;
    return /^\s*(who|what|why|when|where|how|which|can you|could you|would you|do you|are you|is it|tell me|help)\b/i.test(t);
}

function bookingStepIsStale(ctx: BookingContext): boolean {
    if (!ctx.bookingStartedAt) return false;
    const started = Date.parse(ctx.bookingStartedAt);
    return Number.isFinite(started) && Date.now() - started > BOOKING_STEP_TTL_MS;
}

async function clearBookingStep(conversationId: string, ctx: BookingContext): Promise<void> {
    const cleared: BookingContext = { ...ctx, bookingStep: undefined, bookingAttempts: undefined };
    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: { context: cleared as Prisma.InputJsonValue },
    });
}

/** Smart deep link: logs the number in and lands them at whatever step they are actually on. */
async function buildSmartLink(conversationId: string, waPhoneNumber: string): Promise<string> {
    const token = await generateMagicLink(waPhoneNumber, conversationId);
    const base = (process.env.NEXTAUTH_URL ?? 'https://uveraa.com').replace(/\/$/, '');
    return `${base}/api/auth/whatsapp-link/${token}?to=smart`;
}

async function sendGreeting(conversationId: string, waPhoneNumber: string): Promise<void> {
    const link = await buildSmartLink(conversationId, waPhoneNumber);
    await sendWhatsAppReplyButtons(waPhoneNumber, greetingBody(link), GREETING_BUTTONS);
    log('greeting_sent', { conversationId });
}

/** Panel breakdown, then the scheduling question as buttons so the chat is never left open. */
async function sendKnowTest(conversationId: string, waPhoneNumber: string): Promise<void> {
    await sendWhatsAppTextMessage(waPhoneNumber, KNOW_TEST_BODY);
    await sendWhatsAppReplyButtons(waPhoneNumber, KNOW_TEST_PROMPT, YES_NO_BUTTONS);
    log('know_test_sent', { conversationId });
}

/** "Yes" to scheduling: flag it for the team, then collect address and slot. */
async function startBookingFromQuickReply(conversationId: string, waPhoneNumber: string): Promise<void> {
    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: {
            context: {
                bookingStep: 'address',
                bookingStartedAt: new Date().toISOString(),
            } as Prisma.InputJsonValue,
        },
    });
    await createInboxItem({
        conversationId,
        reason: 'blood_test_scheduling_started',
        priority: 'HIGH',
        slaMinutes: 120,
    });
    await recordAutomationEvent(conversationId, 'blood_test_scheduling_started');
    await sendWhatsAppTextMessage(waPhoneNumber, BOOKING_ADDRESS_PROMPT);
    log('booking_flow_started', { conversationId, step: 'address', via: 'quick_reply' });
}

/** Quick-reply taps this journey owns. Returns true when the tap was fully handled. */
async function handleQuickReplyTap(
    incoming: IncomingWhatsappMessage,
    conversationId: string,
    waPhoneNumber: string
): Promise<boolean> {
    const id = (incoming.interactiveReplyId ?? '').trim();
    const title = (incoming.interactiveReplyTitle ?? '').trim();
    if (!id && !title) return false;

    // Match by payload id OR title — Meta templates often echo the button label as the id.
    if (id === QR.knowTest || isKnowTest(id) || isKnowTest(title)) {
        await sendKnowTest(conversationId, waPhoneNumber);
        return true;
    }
    if (id === QR.bookBlood || id === QR.bookYes) {
        await startBookingFromQuickReply(conversationId, waPhoneNumber);
        return true;
    }
    if (id === QR.bookNo) {
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            'No problem. Tell me when you want to book it, or ask me anything else.'
        );
        log('booking_declined', { conversationId });
        return true;
    }
    if (id === QR.talkTeam) {
        await createInboxItem({ conversationId, reason: 'user_requested_human', priority: 'HIGH' });
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            'Sure, I have passed this to our team. Someone will be in touch shortly.'
        );
        log('talk_to_team_requested', { conversationId });
        return true;
    }
    return false;
}

async function handleStartQuestionnaire(conversationId: string, waPhoneNumber: string): Promise<void> {
    const token = await generateMagicLink(waPhoneNumber, conversationId);
    log('start_questionnaire_link', { conversationId, token });
    const base = (process.env.NEXTAUTH_URL ?? 'https://uveraa.com').replace(/\/$/, '');
    const link = `${base}/api/auth/whatsapp-link/${token}`;
    await sendWhatsAppTextMessage(waPhoneNumber, `Click on this link to start questionnaire: ${link}`);
}

async function startBookingFlow(conversationId: string, waPhoneNumber: string): Promise<void> {
    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: { context: { bookingStep: 'address', bookingStartedAt: new Date().toISOString() } },
    });
    await sendWhatsAppTextMessage(
        waPhoneNumber,
        'Please share your complete address for at-home sample collection. (Include flat/house no., street, area, city, and pincode)'
    );
    log('booking_flow_started', { conversationId, step: 'address' });
}

/**
 * Confirm the slot, record it for the admin blood-tests panel, and flag it for the team.
 * Shared by the three-step flow and the combined date-and-time step.
 */
async function finishBooking(
    conversationId: string,
    waPhoneNumber: string,
    ctx: BookingContext
): Promise<void> {
    const cleared: BookingContext = {
        ...ctx,
        bookingStep: undefined,
        bookingAttempts: undefined,
    };
    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: { context: cleared as Prisma.InputJsonValue },
    });

    const summary =
        `✅ Booking request received!\n\n` +
        `📍 Address: ${ctx.bookingAddress}\n` +
        `📅 Date: ${ctx.bookingDate}\n` +
        (ctx.bookingTime ? `🕐 Time: ${ctx.bookingTime}\n` : '') +
        `\nOur team will confirm your slot shortly.`;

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
                    notes: `WhatsApp booking\nAddress: ${ctx.bookingAddress}\nRequested date: ${ctx.bookingDate}\nRequested time: ${ctx.bookingTime ?? 'not given'}`,
                    collectionAddress: ctx.bookingAddress ?? null,
                    requestedDate: ctx.bookingDate ?? null,
                    requestedTime: ctx.bookingTime ?? null,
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
    log('booking_complete', {
        conversationId,
        address: ctx.bookingAddress,
        date: ctx.bookingDate,
        time: ctx.bookingTime,
    });
}

async function handleBookingStep(
    conversationId: string,
    waPhoneNumber: string,
    text: string,
    ctx: BookingContext
): Promise<boolean> {
    const step = ctx.bookingStep;
    if (!step) return false;

    if (bookingStepIsStale(ctx)) {
        log('booking_step_expired', { conversationId, step });
        await clearBookingStep(conversationId, ctx);
        return false;
    }

    if (BOOKING_CANCEL_RE.test(text)) {
        log('booking_cancelled', { conversationId, step, text });
        await clearBookingStep(conversationId, ctx);
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            'No problem, I have stopped the booking. Tell me when you want to pick it back up.'
        );
        return true;
    }

    // A greeting or an unrelated question is not a failed answer, it is a different topic.
    if (isNotAnAnswer(text)) {
        log('booking_step_released', { conversationId, step, text, reason: 'not_an_answer' });
        await clearBookingStep(conversationId, ctx);
        return false;
    }

    if (step === 'address') {
        const result = await normalizeBookingField('address', text);
        if (!result.valid) {
            const attempts = (ctx.bookingAttempts ?? 0) + 1;
            if (attempts >= MAX_BOOKING_ATTEMPTS) {
                log('booking_step_released', { conversationId, step, input: text, reason: 'max_attempts' });
                await clearBookingStep(conversationId, ctx);
                return false;
            }
            await prisma.whatsAppConversation.update({
                where: { id: conversationId },
                data: { context: { ...ctx, bookingAttempts: attempts } as Prisma.InputJsonValue },
            });
            await sendWhatsAppTextMessage(waPhoneNumber, result.hint);
            log('booking_validation_failed', { conversationId, step, input: text, hint: result.hint, attempts });
            return true;
        }
        // Date and time are asked together. The separate 'date' and 'time' steps below still
        // run for conversations already parked on them.
        const updatedCtx: BookingContext = { ...ctx, bookingAddress: result.normalized, bookingStep: 'datetime', bookingAttempts: undefined };
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: { context: updatedCtx as Prisma.InputJsonValue },
        });
        await sendWhatsAppTextMessage(waPhoneNumber, `Got it! 📍\n\n${BOOKING_DATETIME_PROMPT}`);
        log('booking_step_done', { conversationId, step: 'address', normalized: result.normalized, next: 'datetime' });
        return true;
    }

    if (step === 'datetime') {
        const result = await normalizeBookingField('datetime', text);
        if (!result.valid) {
            const attempts = (ctx.bookingAttempts ?? 0) + 1;
            if (attempts >= MAX_BOOKING_ATTEMPTS) {
                log('booking_step_released', { conversationId, step, input: text, reason: 'max_attempts' });
                await clearBookingStep(conversationId, ctx);
                return false;
            }
            await prisma.whatsAppConversation.update({
                where: { id: conversationId },
                data: { context: { ...ctx, bookingAttempts: attempts } as Prisma.InputJsonValue },
            });
            await sendWhatsAppTextMessage(waPhoneNumber, result.hint);
            log('booking_validation_failed', { conversationId, step, input: text, hint: result.hint, attempts });
            return true;
        }

        // "20 June 2026 at 8:00 AM" -> date and time halves for the summary and the record.
        const [datePart, timePart] = result.normalized.split(/\s+at\s+/i);
        const bookingDate = (datePart ?? result.normalized).trim();
        const bookingTime = (timePart ?? '').trim();

        const slotDateKey = parseBookingDateToIstKey(bookingDate);
        if (slotDateKey && isBookingDateBlockedByNextDayCutoff(slotDateKey)) {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                'Bookings for tomorrow close after 10:00 PM IST. Please pick another date and time.'
            );
            log('booking_validation_failed', { conversationId, step, input: text, reason: 'next_day_cutoff' });
            return true;
        }

        await finishBooking(conversationId, waPhoneNumber, {
            ...ctx,
            bookingDate,
            bookingTime,
        });
        return true;
    }

    if (step === 'date') {
        const result = await normalizeBookingField('date', text);
        if (!result.valid) {
            const attempts = (ctx.bookingAttempts ?? 0) + 1;
            if (attempts >= MAX_BOOKING_ATTEMPTS) {
                log('booking_step_released', { conversationId, step, input: text, reason: 'max_attempts' });
                await clearBookingStep(conversationId, ctx);
                return false;
            }
            await prisma.whatsAppConversation.update({
                where: { id: conversationId },
                data: { context: { ...ctx, bookingAttempts: attempts } as Prisma.InputJsonValue },
            });
            await sendWhatsAppTextMessage(waPhoneNumber, result.hint);
            log('booking_validation_failed', { conversationId, step, input: text, hint: result.hint, attempts });
            return true;
        }
        const slotDateKey = parseBookingDateToIstKey(result.normalized);
        if (slotDateKey && isBookingDateBlockedByNextDayCutoff(slotDateKey)) {
            const hint =
                'Bookings for tomorrow are closed after 10:00 PM IST. Please choose another date (e.g. day after tomorrow).';
            await sendWhatsAppTextMessage(waPhoneNumber, hint);
            log('booking_validation_failed', {
                conversationId,
                step,
                input: text,
                hint,
                reason: 'next_day_cutoff',
            });
            return true;
        }
        const updatedCtx: BookingContext = { ...ctx, bookingDate: result.normalized, bookingStep: 'time', bookingAttempts: undefined };
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: { context: updatedCtx as Prisma.InputJsonValue },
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
            const attempts = (ctx.bookingAttempts ?? 0) + 1;
            if (attempts >= MAX_BOOKING_ATTEMPTS) {
                log('booking_step_released', { conversationId, step, input: text, reason: 'max_attempts' });
                await clearBookingStep(conversationId, ctx);
                return false;
            }
            await prisma.whatsAppConversation.update({
                where: { id: conversationId },
                data: { context: { ...ctx, bookingAttempts: attempts } as Prisma.InputJsonValue },
            });
            await sendWhatsAppTextMessage(waPhoneNumber, result.hint);
            log('booking_validation_failed', { conversationId, step, input: text, hint: result.hint, attempts });
            return true;
        }
        await finishBooking(conversationId, waPhoneNumber, {
            ...ctx,
            bookingTime: result.normalized,
        });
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

    // Admin has this chat open — suppress programmed/bot replies; manual admin sends still work.
    if (await isAutomationPausedForConversation(conversationId)) {
        log('automation_paused', { conversationId, reason: 'admin_chat_open' });
        return;
    }

    // Button taps — handled before free-text scanning.
    // Journey CTAs (Know Test / Yes / No / Book blood) must still fire even when the last
    // outbound was typed by an admin — otherwise one manual paste permanently kills the flow.
    if (incoming.interactiveReplyId || incoming.interactiveReplyTitle) {
        // Options an admin attached in the inbox. The tap is already logged; do not
        // treat the label as a journey button or hand it to the agent.
        if (isAdminChoiceButtonId(incoming.interactiveReplyId)) {
            log('admin_choice_selected', {
                conversationId,
                replyId: incoming.interactiveReplyId,
                title: incoming.interactiveReplyTitle,
            });
            return;
        }

        if (await handleKitApproveTap(incoming, conversationId, waPhoneNumber)) return;

        const quickReplyHandled = await handleQuickReplyTap(incoming, conversationId, waPhoneNumber);
        if (quickReplyHandled) return;

        // Buttons the agent generated are just its own topic labels. They must reach the agent
        // as text, not the legacy title matcher below, where a label like "Blood test" would
        // otherwise be read as the T3 scheduling CTA and hijack the answer.
        if (!(incoming.interactiveReplyId ?? '').startsWith(AGENT_BUTTON_PREFIX)) {
            const medicineHandled = await handleMedicineReminderButton(
                incoming,
                conversationId,
                waPhoneNumber
            );
            if (medicineHandled) return;

            const handled = await handleKnownButtonTap(incoming, conversationId, waPhoneNumber);
            if (handled) return;
        }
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

    // Medicine reminder workout-time collection (after Template 1 opt-in).
    const workoutHandled = await handleWorkoutTimeReply(conversationId, waPhoneNumber, text);
    if (workoutHandled) return;

    // Booking flow — takes priority over keyword engine when a booking step is active.
    const bookingCtx = (conversation.context ?? {}) as BookingContext;
    if (bookingCtx.bookingStep) {
        log('booking_step_active', { conversationId, step: bookingCtx.bookingStep, text });
        const handled = await handleBookingStep(conversationId, waPhoneNumber, text, bookingCtx);
        if (handled) return;
    }

    // Greeting / Know Test — fixed product replies. Keep them alive after an admin message.
    if (isGreeting(text)) {
        log('greeting', { conversationId, text });
        await sendGreeting(conversationId, waPhoneNumber);
        return;
    }
    if (isKnowTest(text)) {
        log('know_test', { conversationId });
        await sendKnowTest(conversationId, waPhoneNumber);
        return;
    }

    // Last outbound was typed by an admin in the chat UI — stay silent on free-form replies
    // until a programmed/automated outbound is sent again.
    if (await wasLastOutboundFromAdminChat(conversationId)) {
        log('automation_paused', { conversationId, reason: 'last_outbound_admin_chat' });
        return;
    }

    // "Start Questionnaire" — generate a fresh one-time link and send it.
    if (text.toLowerCase().trim() === 'start questionnaire') {
        log('start_questionnaire', { conversationId, waPhoneNumber });
        await handleStartQuestionnaire(conversationId, waPhoneNumber);
        return;
    }

    log('keyword_scan', { conversationId, text });
    const result = await evaluateIncomingMessage({ conversationId, text });
    const matchedRule = result.matched ? result.rule : null;

    if (matchedRule) {
        log('rule_matched', {
            conversationId,
            ruleKey: matchedRule.key,
            category: matchedRule.category,
            escalationPriority: matchedRule.escalationPriority,
        });
    } else {
        log('no_match', { conversationId, text });
    }

    // AI support agent — answers everyone, unless it has been narrowed back to a pilot list or
    // switched off entirely. Anyone it does not answer waits on a human, never on silence.
    const agentForThisPhone = isAiAgentEnabled() && isAiAgentAllowedPhone(waPhoneNumber);
    if (isAiAgentEnabled() && !agentForThisPhone) {
        // Narrowed to a pilot list and this number is not on it. The earlier journey steps do
        // reply to everyone, so an unanswered question here reads as the chat going dead.
        log('auto_reply_suppressed', { conversationId, reason: 'phone_not_allowlisted' });
        await ensureOpenInboxItem({
            conversationId,
            reason: 'awaiting_human_reply',
            priority: 'NORMAL',
        });
        return;
    }
    if (agentForThisPhone) {
        const agentResult = await handleWithAiAgent({
            conversationId,
            waPhoneNumber,
            text,
            matchedRule,
        });
        if (agentResult.handled) {
            if (matchedRule?.category === 'ESCALATION' && !matchedRule.noHumanFlag) {
                await createInboxItem({
                    conversationId,
                    reason: matchedRule.key,
                    priority: 'NORMAL',
                });
            }
            return;
        }

        // The agent now owns its own hand-off copy and inbox reason for every case it can
        // reason about (no grounding / clinical / needs a human / parse failure), so reaching
        // here means the agent never ran at all — no provider, or it threw. That is an
        // availability problem, not a "couldn't answer" one, and is flagged as such.
        log('ai_agent_fallback', { conversationId, reason: 'agent_unavailable' });
        await Promise.all([
            sendWhatsAppTextMessage(waPhoneNumber, GRACEFUL_FALLBACK),
            createInboxItem({ conversationId, reason: 'ai_agent_unavailable', priority: 'HIGH' }),
        ]);
        return;
    }

    // Keyword / canned reply only when the AI agent is fully disabled.
    if (!matchedRule) {
        await Promise.all([
            sendWhatsAppTextMessage(waPhoneNumber, GRACEFUL_FALLBACK),
            createInboxItem({ conversationId, reason: 'no_keyword_match', priority: 'HIGH' }),
        ]);
        return;
    }

    const qrButtons = (Array.isArray(matchedRule.quickReplyButtons) ? matchedRule.quickReplyButtons : [])
        .filter((b): b is { title: string } => typeof (b as { title?: unknown })?.title === 'string')
        .slice(0, 3)
        .map((b) => ({
            id: b.title.toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 256),
            title: b.title.slice(0, 20),
        }));

    if (qrButtons.length > 0) {
        await sendWhatsAppReplyButtons(waPhoneNumber, matchedRule.replyText, qrButtons);
    } else {
        await sendWhatsAppTextMessage(waPhoneNumber, matchedRule.replyText);
    }

    if (matchedRule.category === 'ESCALATION' && !matchedRule.noHumanFlag) {
        await createInboxItem({
            conversationId,
            reason: matchedRule.key,
            priority: 'NORMAL',
        });
    }
}

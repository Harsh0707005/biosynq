import { prisma } from '@/lib/prisma/db';
import { buildPhoneCandidates } from '@/lib/whatsapp/phone';
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { generateMagicLink } from '@/lib/whatsapp/journey/magicLink';
import { logAppError } from '@/lib/logging/appErrorLog';
import { isAutomationPausedForConversation } from '@/lib/whatsapp/adminPresence';
import { publishUserReportPdf } from '@/lib/ipd/publishUserReportPdf';

// Meta template ID: 1745194189975504 — approved under language `en` (not `en_US`).
const USER_REPORT_GENERATED_TEMPLATE_NAME = 'user_report_generated';
const USER_REPORT_GENERATED_TEMPLATE_LANGUAGE = 'en';

/**
 * Meta template: `user_health_report_notification` (language: en)
 *
 * Header: DOCUMENT (PDF attached at send time)
 * Body:
 *   Hi {{1}},
 *
 *   Here is your health report.
 */
const USER_HEALTH_REPORT_TEMPLATE_NAME = 'user_health_report_notification';
const USER_HEALTH_REPORT_TEMPLATE_LANGUAGE = 'en';

// Meta template ID: 992713006926728
const PAYMENT_TEMPLATE_NAME = 'payment_template';

// Meta template ID: 1537771427903144
const PAYMENT_TEMPLATE_FOLLOW_UP_NAME = 'payment_template_follow_up';

/**
 * Meta template: `payment_template_detailed` (id: 1060458106512938)
 * Body {{1}} = payable amount, {{2}} = supplement count; CTA opens Review & Pay.
 */
const PAYMENT_TEMPLATE_DETAILED_NAME = 'payment_template_detailed';
const PAYMENT_TEMPLATE_DETAILED_LANGUAGE = 'en';

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:phase3:${tag}]`, JSON.stringify(data ?? {}));

async function resolveConv(userId: string) {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { phoneNumber: true, whatsappNumber: true, name: true },
    });
    if (!user) return null;
    const phones = [user.whatsappNumber, user.phoneNumber].filter(
        (p): p is string => Boolean(p && p.trim()),
    );
    const candidates = [...new Set(phones.flatMap((p) => buildPhoneCandidates(p)))];
    if (candidates.length === 0) return null;
    const conv = await prisma.whatsAppConversation.findFirst({
        where: { waPhoneNumber: { in: candidates } },
        select: { id: true, waPhoneNumber: true },
    });
    if (!conv) return null;
    return { conversationId: conv.id, waPhoneNumber: conv.waPhoneNumber, name: user.name ?? 'there' };
}

/** Like resolveConv, but opens a thread so transactional templates can still send. */
async function resolveConvOrCreate(userId: string, event: string) {
    const existing = await resolveConv(userId);
    if (existing) return existing;

    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { phoneNumber: true, whatsappNumber: true, name: true },
    });
    const phone = user?.whatsappNumber || user?.phoneNumber;
    if (!phone) {
        log('no_phone', { userId, event });
        return null;
    }
    const { getOrCreateConversationByPhone } = await import(
        '@/lib/whatsapp/journey/getOrCreateConversationByPhone'
    );
    const conv = await getOrCreateConversationByPhone(phone, {
        name: user?.name,
        state: 'completed',
    });
    return {
        conversationId: conv.id,
        waPhoneNumber: conv.waPhoneNumber,
        name: user?.name ?? 'there',
    };
}

/**
 * Sends the health-report PDF via WhatsApp whenever a report is (re)generated.
 * Fire-and-forget safe — never throws to the caller.
 */
export async function sendUserHealthReportNotification(userId: string): Promise<void> {
    try {
        const ctx = await resolveConvOrCreate(userId, 'user_health_report_notification');
        if (!ctx) {
            log('no_conv', { userId, event: 'user_health_report_notification' });
            return;
        }

        const published = await publishUserReportPdf(userId);
        if (!published) {
            log('pdf_unavailable', { userId });
            return;
        }

        const firstName = (ctx.name.split(/\s+/)[0] || ctx.name || 'there').trim();

        const result = await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: USER_HEALTH_REPORT_TEMPLATE_NAME,
            languageCode: USER_HEALTH_REPORT_TEMPLATE_LANGUAGE,
            // Release often happens while admin has WhatsApp open — still deliver.
            bypassAutomationPause: true,
            messageType: 'ipd',
            components: [
                {
                    type: 'header',
                    parameters: [
                        {
                            type: 'document',
                            document: { link: published.url, filename: published.filename },
                        },
                    ],
                },
                {
                    type: 'body',
                    parameters: [{ type: 'text', text: firstName }],
                },
            ],
        });
        if (!result.success) {
            log('send_failed', { userId, event: 'user_health_report_notification' });
            return;
        }
        await recordAutomationEvent(ctx.conversationId, 'user_health_report_notification_sent');
        log('sent', { event: 'user_health_report_notification', userId, filename: published.filename });
    } catch (err) {
        logAppError('whatsapp.phase3.user_health_report_notification', err, { userId });
    }
}

/** Fires every time a user's health report is (re)generated — unlike other phase3 sends, this is not a one-time event. */
export async function sendUserReportGenerated(userId: string) {
    try {
        const ctx = await resolveConvOrCreate(userId, 'user_report_generated');
        if (!ctx) { log('no_conv', { userId }); return; }

        const token = await generateMagicLink(ctx.waPhoneNumber, ctx.conversationId);
        const firstName = templateParam(
            (ctx.name.split(/\s+/)[0] || ctx.name || 'there').trim(),
            'there',
        );

        const result = await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: USER_REPORT_GENERATED_TEMPLATE_NAME,
            languageCode: USER_REPORT_GENERATED_TEMPLATE_LANGUAGE,
            // Admin "Release to user" usually happens with the WhatsApp thread open, which
            // sets automationPausedUntil — same bypass as payment/shipped/delivered.
            bypassAutomationPause: true,
            messageType: 'ipd',
            components: [
                { type: 'body', parameters: [{ type: 'text', text: firstName }] },
                {
                    type: 'button',
                    sub_type: 'url',
                    index: '0',
                    parameters: [{ type: 'text', text: `${token}?to=dashboard` }],
                },
            ],
        });
        if (!result.success) {
            log('send_failed', { userId, event: 'user_report_generated', error: result.error ?? null });
            return;
        }
        await recordAutomationEvent(ctx.conversationId, 'user_report_generated');
        log('sent', { event: 'user_report_generated', userId });
    } catch (err) {
        logAppError('whatsapp.phase3.user_report_generated', err, { userId });
    }
}

/** Records the moment an IPD is released to the user (admin "Release to User") — anchors the 2h detailed + 6h payment-reminder ticks. */
export async function markIpdReleasedToUser(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) { log('no_conv', { userId }); return; }
        await recordAutomationEvent(ctx.conversationId, 'ipd_released_to_user');
    } catch (err) {
        logAppError('whatsapp.phase3.mark_released_to_user', err, { userId });
    }
}

/**
 * 2h-unpaid detailed payment nudge — fired by runPhase3Tick after IPD release.
 * Quotes the full Review & Pay amount (all optionals) and deep-links to checkout.
 */
export async function sendPaymentDetailedReminder(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) {
            log('no_conv', { userId, event: 'payment_template_detailed' });
            return;
        }
        if (await isAutomationPausedForConversation(ctx.conversationId)) {
            log('automation_paused', { userId, conversationId: ctx.conversationId });
            return;
        }
        if (await hasAutomationEventFired(ctx.conversationId, 'payment_template_detailed_sent')) {
            return;
        }

        const { getKitPaymentSummary } = await import('@/lib/pricing/kitPaymentSummary');
        const summary = await getKitPaymentSummary(userId);
        if (!summary) {
            log('no_price', { userId, event: 'payment_template_detailed' });
            return;
        }

        const token = await generateMagicLink(ctx.waPhoneNumber, ctx.conversationId);
        const result = await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: PAYMENT_TEMPLATE_DETAILED_NAME,
            languageCode: PAYMENT_TEMPLATE_DETAILED_LANGUAGE,
            messageType: 'orderLifecycle',
            components: [
                {
                    type: 'body',
                    parameters: [
                        { type: 'text', text: summary.amount.toLocaleString('en-IN') },
                        { type: 'text', text: String(summary.supplementCount) },
                    ],
                },
                {
                    type: 'button',
                    sub_type: 'url',
                    index: '0',
                    parameters: [{ type: 'text', text: `${token}?to=checkout` }],
                },
            ],
        });
        if (!result.success) {
            log('send_failed', { userId, event: 'payment_template_detailed' });
            return;
        }

        await recordAutomationEvent(ctx.conversationId, 'payment_template_detailed_sent', {
            amount: summary.amount,
            supplementCount: summary.supplementCount,
        });
        log('sent', { event: 'payment_template_detailed', userId, amount: summary.amount });
    } catch (err) {
        logAppError('whatsapp.phase3.payment_template_detailed', err, { userId });
    }
}

/** 6h-unpaid reminder — fired by runPhase3Tick, once per conversation. */
export async function sendPaymentReminder(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) { log('no_conv', { userId }); return; }
        if (await isAutomationPausedForConversation(ctx.conversationId)) {
            log('automation_paused', { userId, conversationId: ctx.conversationId });
            return;
        }
        if (await hasAutomationEventFired(ctx.conversationId, 'payment_template_sent')) return;

        const token = await generateMagicLink(ctx.waPhoneNumber, ctx.conversationId);

        const result = await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: PAYMENT_TEMPLATE_NAME,
            messageType: 'orderLifecycle',
            components: [
                { type: 'body', parameters: [{ type: 'text', text: ctx.name }] },
                {
                    type: 'button',
                    sub_type: 'url',
                    index: '0',
                    parameters: [{ type: 'text', text: `${token}?to=dashboard` }],
                },
            ],
        });
        if (!result.success) return;
        await recordAutomationEvent(ctx.conversationId, 'payment_template_sent');
        log('sent', { event: 'payment_template', userId });
    } catch (err) {
        logAppError('whatsapp.phase3.payment_reminder', err, { userId });
    }
}

/** 6h-after-payment_template follow-up — fired by runPhase3Tick, once per conversation, only if still unpaid. */
export async function sendPaymentFollowUpReminder(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) { log('no_conv', { userId }); return; }
        if (await isAutomationPausedForConversation(ctx.conversationId)) {
            log('automation_paused', { userId, conversationId: ctx.conversationId });
            return;
        }
        if (await hasAutomationEventFired(ctx.conversationId, 'payment_template_follow_up_sent')) return;

        const token = await generateMagicLink(ctx.waPhoneNumber, ctx.conversationId);

        const result = await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: PAYMENT_TEMPLATE_FOLLOW_UP_NAME,
            messageType: 'orderLifecycle',
            components: [
                { type: 'body', parameters: [{ type: 'text', text: ctx.name }] },
                {
                    type: 'button',
                    sub_type: 'url',
                    index: '0',
                    parameters: [{ type: 'text', text: `${token}?to=dashboard` }],
                },
            ],
        });
        if (!result.success) return;
        await recordAutomationEvent(ctx.conversationId, 'payment_template_follow_up_sent');
        log('sent', { event: 'payment_template_follow_up', userId });
    } catch (err) {
        logAppError('whatsapp.phase3.payment_followup_reminder', err, { userId });
    }
}

export async function sendPhase3PlanReady(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) { log('no_conv', { userId }); return; }
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_plan_ready_sent')) return;

        await prisma.whatsAppConversation.update({
            where: { id: ctx.conversationId },
            data: { phase: 3, phaseEnteredAt: new Date() },
        });

        log('skipped_text', { event: 'plan_ready', userId, reason: 'awaiting_meta_template' });
    } catch (err) {
        logAppError('whatsapp.phase3.plan_ready', err, { userId });
    }
}

export async function sendPhase3PlanFollowUp(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_plan_followup_sent')) return;

        log('skipped_text', { event: 'plan_followup', userId, reason: 'awaiting_meta_template' });
    } catch (err) {
        logAppError('whatsapp.phase3.plan_followup', err, { userId });
    }
}

export async function sendPhase3PaymentLink(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_payment_link_sent')) return;

        log('skipped_text', { event: 'payment_link', userId, reason: 'awaiting_meta_template' });
    } catch (err) {
        logAppError('whatsapp.phase3.payment_link', err, { userId });
    }
}

export async function sendPhase3DoctorDelayed(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_doctor_delayed_sent')) return;

        log('skipped_text', { event: 'doctor_delayed', userId, reason: 'awaiting_meta_template' });
    } catch (err) {
        logAppError('whatsapp.phase3.doctor_delayed', err, { userId });
    }
}

export async function sendPhase3PlanExpiring(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_plan_expiry_day5_sent')) return;

        log('skipped_text', { event: 'plan_expiry_day5', userId, reason: 'awaiting_meta_template' });
    } catch (err) {
        logAppError('whatsapp.phase3.plan_expiry_day5', err, { userId });
    }
}

export async function sendPhase3PlanExpired(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_plan_expiry_day7_sent')) return;

        log('skipped_text', { event: 'plan_expiry_day7', userId, reason: 'awaiting_meta_template' });
    } catch (err) {
        logAppError('whatsapp.phase3.plan_expiry_day7', err, { userId });
    }
}

export async function sendPhase3TypeCEscalation(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_type_c_escalation_sent')) return;

        log('skipped_text', { event: 'type_c_escalation', userId, reason: 'awaiting_meta_template' });
    } catch (err) {
        logAppError('whatsapp.phase3.type_c_escalation', err, { userId });
    }
}

/**
 * Meta template: `user_order_payment_confirmed` (id: 1762369418440944, language: en)
 *
 * Body:
 *   Hi {{1}},
 *
 *   We've received your payment of {{2}} for order {{3}}.
 *
 *   Your kit includes:
 *   {{4}}
 *
 *   We're processing your order now and will keep you updated.
 *
 * CTA button (URL):
 *   Label: "View dashboard"
 *   URL:   https://uveraa.com/api/auth/whatsapp-link/{{1}}
 */
const USER_ORDER_PAYMENT_CONFIRMED_TEMPLATE_NAME = 'user_order_payment_confirmed';
const USER_ORDER_PAYMENT_CONFIRMED_TEMPLATE_LANGUAGE = 'en';

function formatInr(amount: number): string {
    return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function templateParam(value: string | null | undefined, fallback = '—'): string {
    const cleaned = (value ?? '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return fallback;
    return cleaned.length > 500 ? `${cleaned.slice(0, 497)}...` : cleaned;
}

/**
 * WhatsApp payment confirmation with the supplements the user actually paid for
 * (mandatory + selected optional). Call after finalizePaidOrderExtras so the
 * paid stack snapshot is on the order.
 */
export async function sendUserOrderPaymentConfirmed(
    userId: string,
    orderId: string,
): Promise<void> {
    try {
        const ctx = await resolveConvOrCreate(userId, 'user_order_payment_confirmed');
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, `user_order_payment_confirmed_sent:${orderId}`)) {
            log('already_sent', { userId, orderId });
            return;
        }

        const order = await prisma.order.findUnique({
            where: { id: orderId },
            select: {
                id: true,
                uvOrderId: true,
                amount: true,
                currency: true,
                paidStackSnapshot: true,
            },
        });
        if (!order) {
            log('order_missing', { userId, orderId });
            return;
        }

        const { parsePaidStackSnapshotAsync, formatPaidSupplementsForMessage } = await import(
            '@/lib/ops/paidStackSnapshot'
        );
        const snapshot = await parsePaidStackSnapshotAsync(order.paidStackSnapshot);
        const supplements = formatPaidSupplementsForMessage(snapshot);
        const firstName = templateParam(
            (ctx.name.split(/\s+/)[0] || ctx.name || 'there').trim(),
            'there',
        );
        const amountLabel = templateParam(formatInr(order.amount), 'your payment');
        const orderLabel = templateParam(order.uvOrderId || order.id);

        const token = await generateMagicLink(ctx.waPhoneNumber, ctx.conversationId);

        const result = await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: USER_ORDER_PAYMENT_CONFIRMED_TEMPLATE_NAME,
            languageCode: USER_ORDER_PAYMENT_CONFIRMED_TEMPLATE_LANGUAGE,
            // Same as shipped/delivered: still send if an admin has the chat open
            // (admin mark-paid often happens while the thread is open).
            bypassAutomationPause: true,
            messageType: 'orderLifecycle',
            components: [
                {
                    type: 'body',
                    parameters: [
                        { type: 'text', text: firstName },
                        { type: 'text', text: amountLabel },
                        { type: 'text', text: orderLabel },
                        { type: 'text', text: templateParam(supplements, 'your personalized supplement kit') },
                    ],
                },
                {
                    type: 'button',
                    sub_type: 'url',
                    index: '0',
                    parameters: [{ type: 'text', text: `${token}?to=dashboard` }],
                },
            ],
        });
        if (!result.success) {
            log('send_failed', {
                userId,
                orderId,
                event: 'user_order_payment_confirmed',
                error: result.error ?? null,
            });
            return;
        }

        await prisma.whatsAppConversation.update({
            where: { id: ctx.conversationId },
            data: { phase: 4, phaseEnteredAt: new Date() },
        });
        await recordAutomationEvent(ctx.conversationId, 'phase3_payment_confirmed_sent');
        await recordAutomationEvent(ctx.conversationId, 'user_order_payment_confirmed_sent');
        await recordAutomationEvent(ctx.conversationId, `user_order_payment_confirmed_sent:${orderId}`);
        log('sent', { event: 'user_order_payment_confirmed', userId, orderId, orderLabel });
    } catch (err) {
        logAppError('whatsapp.phase3.user_order_payment_confirmed', err, { userId, orderId });
    }
}

export async function sendPhase3PaymentConfirmed(userId: string, orderId?: string) {
    try {
        if (orderId) {
            await sendUserOrderPaymentConfirmed(userId, orderId);
            return;
        }

        // Legacy path (no order id) — still advance phase / record the event.
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_payment_confirmed_sent')) return;

        await prisma.whatsAppConversation.update({
            where: { id: ctx.conversationId },
            data: { phase: 4, phaseEnteredAt: new Date() },
        });

        await recordAutomationEvent(ctx.conversationId, 'phase3_payment_confirmed_sent');
        log('phase_advanced', { event: 'payment_confirmed', userId, phaseNow: 4, reason: 'no_order_id' });
    } catch (err) {
        logAppError('whatsapp.phase3.payment_confirmed', err, { userId, orderId });
    }
}

/**
 * Meta template: `user_order_shipped` (language: en)
 *
 * Body:
 *   Hi {{1}},
 *
 *   Your personalized kit has shipped.
 *
 *   Order: {{2}}
 *   Tracking number: {{3}}
 *
 *   Tap Track shipment below for live tracking, or open your dashboard.
 *
 * CTA buttons (URL):
 *   0 — "Track shipment"
 *       URL: https://uveraa.com/api/track/{{1}}
 *       (dynamic suffix = AWB or order id → redirects to RapidShyp / NimbusPost)
 *   1 — "View dashboard"
 *       URL: https://uveraa.com/api/auth/whatsapp-link/{{1}}
 */
const USER_ORDER_SHIPPED_TEMPLATE_NAME = 'user_order_shipped';
const USER_ORDER_SHIPPED_TEMPLATE_LANGUAGE = 'en';

/**
 * WhatsApp when Ops marks an order SHIPPED. Creates a conversation if the user
 * has a phone but no prior WhatsApp thread. Fire-and-forget safe.
 */
export async function sendUserOrderShipped(userId: string, orderId: string): Promise<void> {
    try {
        let ctx = await resolveConv(userId);
        if (!ctx) {
            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: { phoneNumber: true, whatsappNumber: true, name: true },
            });
            const phone = user?.whatsappNumber || user?.phoneNumber;
            if (!phone) {
                log('no_phone', { userId, event: 'user_order_shipped' });
                return;
            }
            const { getOrCreateConversationByPhone } = await import(
                '@/lib/whatsapp/journey/getOrCreateConversationByPhone'
            );
            const conv = await getOrCreateConversationByPhone(phone, {
                name: user?.name,
                state: 'completed',
            });
            ctx = {
                conversationId: conv.id,
                waPhoneNumber: conv.waPhoneNumber,
                name: user?.name ?? 'there',
            };
        }

        const eventKey = `user_order_shipped:${orderId}`;
        if (await hasAutomationEventFired(ctx.conversationId, eventKey)) {
            log('already_sent', { userId, orderId, event: 'user_order_shipped' });
            return;
        }

        const order = await prisma.order.findUnique({
            where: { id: orderId },
            select: {
                id: true,
                uvOrderId: true,
                trackingNumber: true,
                rapidshypShipment: true,
                nimbuspostShipment: true,
                shiprocketShipment: true,
            },
        });
        if (!order) {
            log('order_missing', { userId, orderId, event: 'user_order_shipped' });
            return;
        }

        const { resolveOrderTrackingUrl } = await import('@/lib/shipping/trackingUrl');
        const trackingUrl = resolveOrderTrackingUrl(order);

        const firstName = (ctx.name.split(/\s+/)[0] || ctx.name || 'there').trim();
        const orderLabel = order.uvOrderId || order.id;
        const trackingLabel = order.trackingNumber?.trim()
            ? order.trackingNumber.trim()
            : 'We will share tracking soon';
        // Dynamic URL button suffix for /api/track/{{1}} — prefer AWB, else order id.
        const trackButtonSuffix = order.trackingNumber?.trim() || order.id;

        const token = await generateMagicLink(ctx.waPhoneNumber, ctx.conversationId);

        const result = await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: USER_ORDER_SHIPPED_TEMPLATE_NAME,
            languageCode: USER_ORDER_SHIPPED_TEMPLATE_LANGUAGE,
            // Ops often has the chat open when marking shipped — still deliver.
            bypassAutomationPause: true,
            messageType: 'orderLifecycle',
            components: [
                {
                    type: 'body',
                    parameters: [
                        { type: 'text', text: templateParam(firstName, 'there') },
                        { type: 'text', text: templateParam(orderLabel) },
                        { type: 'text', text: templateParam(trackingLabel) },
                    ],
                },
                {
                    type: 'button',
                    sub_type: 'url',
                    index: '0',
                    parameters: [{ type: 'text', text: trackButtonSuffix }],
                },
                {
                    type: 'button',
                    sub_type: 'url',
                    index: '1',
                    parameters: [{ type: 'text', text: `${token}?to=dashboard` }],
                },
            ],
        });
        if (!result.success) {
            log('send_failed', { userId, orderId, event: 'user_order_shipped' });
            return;
        }

        await recordAutomationEvent(ctx.conversationId, eventKey, {
            orderId,
            uvOrderId: order.uvOrderId,
            trackingNumber: order.trackingNumber,
            trackingUrl,
        });
        log('sent', { event: 'user_order_shipped', userId, orderId, orderLabel, trackingUrl });
    } catch (err) {
        logAppError('whatsapp.phase3.user_order_shipped', err, { userId, orderId });
    }
}

/**
 * Meta template: `user_order_delivered` (language: en)
 *
 * Body:
 *   Hi {{1}},
 *
 *   Your kit has been delivered!
 *
 *   Order: {{2}}
 *
 *   When you take your first sachet, start Day 1 in your tracker so we can follow your 30-day cycle with you.
 *
 * CTA button (URL):
 *   Label: "Start Day 1"
 *   URL:   https://uveraa.com/api/auth/whatsapp-link/{{1}}
 */
const USER_ORDER_DELIVERED_TEMPLATE_NAME = 'user_order_delivered';
const USER_ORDER_DELIVERED_TEMPLATE_LANGUAGE = 'en';

/**
 * WhatsApp when Ops marks an order DELIVERED — prompts the user to start Day 1
 * via a magic link that lands on the kit tracker. Fire-and-forget safe.
 */
export async function sendUserOrderDelivered(userId: string, orderId: string): Promise<void> {
    try {
        let ctx = await resolveConv(userId);
        if (!ctx) {
            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: { phoneNumber: true, whatsappNumber: true, name: true },
            });
            const phone = user?.whatsappNumber || user?.phoneNumber;
            if (!phone) {
                log('no_phone', { userId, event: 'user_order_delivered' });
                return;
            }
            const { getOrCreateConversationByPhone } = await import(
                '@/lib/whatsapp/journey/getOrCreateConversationByPhone'
            );
            const conv = await getOrCreateConversationByPhone(phone, {
                name: user?.name,
                state: 'completed',
            });
            ctx = {
                conversationId: conv.id,
                waPhoneNumber: conv.waPhoneNumber,
                name: user?.name ?? 'there',
            };
        }

        const eventKey = `user_order_delivered:${orderId}`;
        if (await hasAutomationEventFired(ctx.conversationId, eventKey)) {
            log('already_sent', { userId, orderId, event: 'user_order_delivered' });
            return;
        }

        const order = await prisma.order.findUnique({
            where: { id: orderId },
            select: { id: true, uvOrderId: true },
        });
        if (!order) {
            log('order_missing', { userId, orderId, event: 'user_order_delivered' });
            return;
        }

        const firstName = (ctx.name.split(/\s+/)[0] || ctx.name || 'there').trim();
        const orderLabel = order.uvOrderId || order.id;
        const token = await generateMagicLink(ctx.waPhoneNumber, ctx.conversationId);

        const result = await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: USER_ORDER_DELIVERED_TEMPLATE_NAME,
            languageCode: USER_ORDER_DELIVERED_TEMPLATE_LANGUAGE,
            bypassAutomationPause: true,
            messageType: 'orderLifecycle',
            components: [
                {
                    type: 'body',
                    parameters: [
                        { type: 'text', text: templateParam(firstName, 'there') },
                        { type: 'text', text: templateParam(orderLabel) },
                    ],
                },
                {
                    type: 'button',
                    sub_type: 'url',
                    index: '0',
                    parameters: [{ type: 'text', text: `${token}?to=day1` }],
                },
            ],
        });
        if (!result.success) {
            log('send_failed', { userId, orderId, event: 'user_order_delivered' });
            return;
        }

        await recordAutomationEvent(ctx.conversationId, eventKey, {
            orderId,
            uvOrderId: order.uvOrderId,
        });
        log('sent', { event: 'user_order_delivered', userId, orderId, orderLabel });
    } catch (err) {
        logAppError('whatsapp.phase3.user_order_delivered', err, { userId, orderId });
    }
}

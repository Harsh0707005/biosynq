/**
 * When a doctor releases someone's plan and they have already paid for the package, the one thing
 * left is their yes and where to send it. This asks for that on WhatsApp, quoting the supplements
 * and the delivery details already on file, and lets them approve with one tap.
 *
 * Meta template: `kit_confirmation_request` (language: en, category: utility)
 *
 *   Hi {{1}}, your Uveraa supplements are ready for your approval.
 *
 *   Your doctor has chosen: {{2}}.
 *
 *   Your current delivery details: {{3}}.
 *
 *   Tap Approve to confirm, and we will prepare and dispatch your kit to this address. To change
 *   the address or look at the plan first, open your dashboard and confirm it there.
 *
 *   Buttons:
 *     1. Quick reply  — "Approve"
 *     2. URL (static) — "Open dashboard" → https://uveraa.com/dashboard
 *
 * The Approve tap comes back with the payload below and is handled by handleKitApproveTap.
 */

import { prisma } from '@/lib/prisma/db';
import { sendWhatsAppTemplateMessage, sendWhatsAppTextMessage } from '@/lib/whatsapp/sendWhatsapp';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { inFailureCooldown, recordSendFailure } from '@/lib/whatsapp/journey/sendCooldown';
import { buildPaidStackFromIpd, formatPaidSupplementsForMessage } from '@/lib/ops/paidStackSnapshot';
import {
    confirmKitForUser,
    getKitConfirmationState,
    getSavedDeliveryDetails,
    type DeliveryDetails,
} from '@/lib/plan/kitConfirmation';
import { resolveUserIdForConversation } from '@/lib/whatsapp/medicineReminders/inbound';
import { logAppError } from '@/lib/logging/appErrorLog';

export const KIT_CONFIRMATION_TEMPLATE = 'kit_confirmation_request';
export const KIT_APPROVE_PAYLOAD = 'kit_confirm_approve';
const SENT_EVENT = 'kit_confirmation_request_sent';
const DASHBOARD_URL = 'https://uveraa.com/dashboard';

/**
 * How far back the retry sweep looks. Long enough to recover anyone stranded by the Meta approval
 * gap, short enough that a plan released months ago and deliberately left unconfirmed is not
 * dredged up as if it were new.
 */
const RETRY_WINDOW_MS = 45 * 24 * 60 * 60 * 1000;

/** Caps the first tick after deploy, so a backlog goes out over a few hours, not in one burst. */
const MAX_RETRIES_PER_TICK = 15;

/** One line, no line breaks: template parameters cannot contain them. */
function oneLine(details: DeliveryDetails): string {
    const place = [details.city, details.state].filter(Boolean).join(', ');
    return [details.name, details.address, place, details.pincode, details.phone ? `Phone ${details.phone}` : '']
        .filter(Boolean)
        .join(', ')
        .replace(/\s+/g, ' ')
        .trim();
}

const complete = (d: DeliveryDetails | null): d is DeliveryDetails =>
    Boolean(d && d.name && d.phone && d.address && /^\d{6}$/.test(d.pincode));

export async function sendKitConfirmationRequest(userId: string): Promise<void> {
    try {
        const state = await getKitConfirmationState(userId);
        if (!state.required) return;

        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { name: true, phoneNumber: true, whatsappNumber: true },
        });
        const phone = user?.phoneNumber || user?.whatsappNumber;
        if (!phone) return;

        const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(phone);
        if (await hasAutomationEventFired(conversationId, SENT_EVENT)) return;
        // A send that failed is not retried immediately. Without this, every trigger tried again
        // at once: two identical messages went to one customer a minute apart while the template
        // was still awaiting approval at Meta.
        if (await inFailureCooldown(conversationId, SENT_EVENT)) return;

        const stack = await buildPaidStackFromIpd(userId, []);
        const details = await getSavedDeliveryDetails(userId);
        const detailsText = complete(details)
            ? oneLine(details)
            : 'none saved yet, please add them on your dashboard before approving';

        const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
            templateName: KIT_CONFIRMATION_TEMPLATE,
            bypassAutomationPause: true,
            components: [
                {
                    type: 'body',
                    parameters: [
                        { type: 'text', text: user?.name?.trim().split(/\s+/)[0] || 'there' },
                        { type: 'text', text: formatPaidSupplementsForMessage(stack) },
                        { type: 'text', text: detailsText },
                    ],
                },
                {
                    type: 'button',
                    sub_type: 'quick_reply',
                    index: '0',
                    parameters: [{ type: 'payload', payload: KIT_APPROVE_PAYLOAD }],
                },
            ],
        });
        if (result.success) {
            await recordAutomationEvent(conversationId, SENT_EVENT);
        } else {
            await recordSendFailure(conversationId, SENT_EVENT);
        }
    } catch (err) {
        logAppError('whatsapp.kit_confirmation_request', err, { userId });
        // A throw is a failed attempt too. Without recording it, a fault in building the
        // message (rather than in sending it) escaped the cooldown and the tick retried it
        // every 15 minutes indefinitely, logging the same error each time.
        try {
            const phone = await phoneForUser(userId);
            if (phone) {
                const { id: conversationId } = await getOrCreateConversationByPhone(phone);
                await recordSendFailure(conversationId, SENT_EVENT);
            }
        } catch {
            // The cooldown is a courtesy; failing to record it must not mask the error above.
        }
    }
}

async function phoneForUser(userId: string): Promise<string | null> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { phoneNumber: true, whatsappNumber: true },
    });
    return user?.phoneNumber || user?.whatsappNumber || null;
}

/**
 * Sends the approval request to anyone who still needs it and has not had one.
 *
 * The request itself goes out once, the moment an admin releases the plan. When that one send
 * fails the customer is stranded: they never learn their plan is ready, so they never approve,
 * so the kit is never packed, and nothing tries again. That is what happened while
 * `kit_confirmation_request` was awaiting approval at Meta — every release in that window was
 * lost silently.
 *
 * This runs from the 15-minute tick and closes that hole. `sendKitConfirmationRequest` already
 * refuses to send twice, so the only people who get anything here are the ones who got nothing.
 */
export async function runKitConfirmationRetries(): Promise<{ processed: number; actions: string[] }> {
    const actions: string[] = [];

    // Everyone whose plan has been released. Whether they still need the message is decided per
    // person by getKitConfirmationState, which also rules out anyone who has already confirmed.
    const released = await prisma.iPD.findMany({
        where: {
            state: { in: ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW'] },
            updatedAt: { gte: new Date(Date.now() - RETRY_WINDOW_MS) },
        },
        orderBy: { updatedAt: 'desc' },
        select: { userId: true },
    });
    const userIds = [...new Set(released.map((r) => r.userId))];

    for (const userId of userIds) {
        if (actions.length >= MAX_RETRIES_PER_TICK) break;
        try {
            const state = await getKitConfirmationState(userId);
            if (!state.required) continue;

            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: { phoneNumber: true, whatsappNumber: true },
            });
            const phone = user?.phoneNumber || user?.whatsappNumber;
            if (!phone) continue;

            // Checked here only so the tick can report what it actually did; the sender
            // re-checks it and is the thing that decides.
            const { id: conversationId } = await getOrCreateConversationByPhone(phone);
            if (await hasAutomationEventFired(conversationId, SENT_EVENT)) continue;
            if (await inFailureCooldown(conversationId, SENT_EVENT)) continue;

            await sendKitConfirmationRequest(userId);
            if (await hasAutomationEventFired(conversationId, SENT_EVENT)) {
                actions.push(`kit_confirmation_retry:${userId.slice(-6)}`);
            }
        } catch (err) {
            logAppError('whatsapp.kit_confirmation_retry', err, { userId });
        }
    }

    return { processed: userIds.length, actions };
}

/** True when the tap was the Approve button on that message, whatever the outcome. */
export async function handleKitApproveTap(
    incoming: { interactiveReplyId?: string },
    conversationId: string,
    waPhoneNumber: string,
): Promise<boolean> {
    if ((incoming.interactiveReplyId ?? '').trim() !== KIT_APPROVE_PAYLOAD) return false;

    const reply = (text: string) => sendWhatsAppTextMessage(waPhoneNumber, text);
    try {
        const userId = await resolveUserIdForConversation(conversationId, waPhoneNumber);
        if (!userId) {
            await reply(`We could not match this number to an account. Please approve on your dashboard: ${DASHBOARD_URL}`);
            return true;
        }

        const details = await getSavedDeliveryDetails(userId);
        if (!complete(details)) {
            await reply(
                `We do not have a full delivery address for you yet. Please add it and approve on your dashboard: ${DASHBOARD_URL}`,
            );
            return true;
        }

        const result = await confirmKitForUser(userId, details);
        if (!result.ok) {
            await reply(`${result.error} You can also approve on your dashboard: ${DASHBOARD_URL}`);
            return true;
        }

        await reply(
            result.alreadyConfirmed
                ? 'You have already approved your kit, so there is nothing more to do. We will message you when it ships.'
                : `Approved, thank you. We will prepare your kit and dispatch it to:\n${oneLine(details)}\n\nWe will message you when it ships. To change the address before it goes out, reply here.`,
        );
    } catch (err) {
        logAppError('whatsapp.kit_approve_tap', err, { conversationId });
        await reply(`Something went wrong approving your kit. Please approve on your dashboard: ${DASHBOARD_URL}`);
    }
    return true;
}

/**
 * The receipt for saying yes: sent once the customer has confirmed their kit, so the approval
 * is acknowledged and they know when it ships.
 *
 * Meta template: `final_personalized_stack` (language: en, category: utility)
 *   {{1}} first name, {{2}} order id.
 */
export const FINAL_STACK_TEMPLATE = 'final_personalized_stack';

export async function sendKitConfirmedReceipt(input: {
    userId: string;
    uvOrderId: string | null;
}): Promise<void> {
    try {
        const user = await prisma.user.findUnique({
            where: { id: input.userId },
            select: { name: true, phoneNumber: true, whatsappNumber: true },
        });
        const phone = user?.phoneNumber || user?.whatsappNumber;
        if (!phone) return;

        const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(phone);
        const eventKey = `kit_confirmed_receipt:${input.uvOrderId ?? input.userId}`;
        if (await hasAutomationEventFired(conversationId, eventKey)) return;

        const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
            templateName: FINAL_STACK_TEMPLATE,
            bypassAutomationPause: true,
            components: [
                {
                    type: 'body',
                    parameters: [
                        { type: 'text', text: user?.name?.trim().split(/\s+/)[0] || 'there' },
                        { type: 'text', text: input.uvOrderId ?? 'your order' },
                    ],
                },
            ],
        });
        if (result.success) await recordAutomationEvent(conversationId, eventKey);
    } catch (err) {
        logAppError('whatsapp.final_personalized_stack', err, { userId: input.userId });
    }
}

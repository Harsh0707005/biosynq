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
        if (result.success) await recordAutomationEvent(conversationId, SENT_EVENT);
    } catch (err) {
        logAppError('whatsapp.kit_confirmation_request', err, { userId });
    }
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

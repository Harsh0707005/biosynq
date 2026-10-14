/**
 * WhatsApp updates as a kit order moves along: payment received, shipped, delivered.
 *
 * Every status change (payment verification, ops updates, the courier webhooks) already goes through
 * `notifyUserOrderStatusEmail`, which calls `notifyUserOrderStatusWhatsApp` below, so one hook covers
 * RapidShyp, NimbusPost, Shiprocket and manual ops. Each message goes once per order.
 *
 * Meta templates (already approved, language en):
 *
 *   user_order_payment_confirmed — body {{1}} first name, {{2}} amount, {{3}} order, {{4}} supplements;
 *     button 0 URL https://uveraa.com/api/auth/whatsapp-link/{{1}} ("View dashboard")
 *   user_order_shipped — body {{1}} first name, {{2}} order, {{3}} tracking number;
 *     button 0 URL https://uveraa.com/api/track/{{1}} ("Track shipment"),
 *     button 1 URL https://uveraa.com/api/auth/whatsapp-link/{{1}} ("View dashboard")
 *   user_order_delivered — body {{1}} first name, {{2}} order;
 *     button 0 URL https://uveraa.com/api/auth/whatsapp-link/{{1}} ("Start Day 1")
 */
import { prisma } from '@/lib/prisma/db';
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { generateMagicLink } from '@/lib/whatsapp/journey/magicLink';
import { logAppError } from '@/lib/logging/appErrorLog';

export const ORDER_PAYMENT_TEMPLATE = 'user_order_payment_confirmed';
export const ORDER_SHIPPED_TEMPLATE = 'user_order_shipped';
export const ORDER_DELIVERED_TEMPLATE = 'user_order_delivered';

const param = (value: string | null | undefined, fallback = '—'): string => {
    const cleaned = (value ?? '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return fallback;
    return cleaned.length > 500 ? `${cleaned.slice(0, 497)}...` : cleaned;
};

const text = (t: string) => ({ type: 'text' as const, text: t });
const urlButton = (index: '0' | '1', suffix: string) => ({
    type: 'button' as const,
    sub_type: 'url' as const,
    index,
    parameters: [text(suffix)],
});

/** Sends the message that matches a new order status. Never throws; statuses without a template are ignored. */
export async function notifyUserOrderStatusWhatsApp(userId: string, orderId: string, status: string): Promise<void> {
    if (status !== 'NEW' && status !== 'SHIPPED' && status !== 'DELIVERED') return;
    try {
        const [user, order] = await Promise.all([
            prisma.user.findUnique({
                where: { id: userId },
                select: { name: true, phoneNumber: true, whatsappNumber: true },
            }),
            prisma.order.findUnique({
                where: { id: orderId },
                select: {
                    id: true,
                    uvOrderId: true,
                    amount: true,
                    trackingNumber: true,
                    paidStackSnapshot: true,
                },
            }),
        ]);
        const phone = user?.whatsappNumber || user?.phoneNumber;
        if (!user || !order || !phone) return;

        const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(phone, {
            name: user.name,
            state: 'completed',
        });
        const eventKey = `order_whatsapp:${status}:${order.id}`;
        if (await hasAutomationEventFired(conversationId, eventKey)) return;

        const firstName = param(user.name?.trim().split(/\s+/)[0], 'there');
        const orderLabel = param(order.uvOrderId || order.id);
        const token = await generateMagicLink(waPhoneNumber, conversationId);

        let templateName: string;
        let components;
        if (status === 'NEW') {
            const { parsePaidStackSnapshotAsync, formatPaidSupplementsForMessage } = await import(
                '@/lib/ops/paidStackSnapshot'
            );
            const supplements = formatPaidSupplementsForMessage(await parsePaidStackSnapshotAsync(order.paidStackSnapshot));
            templateName = ORDER_PAYMENT_TEMPLATE;
            components = [
                {
                    type: 'body' as const,
                    parameters: [
                        text(firstName),
                        text(`₹${Math.round(order.amount).toLocaleString('en-IN')}`),
                        text(orderLabel),
                        text(param(supplements, 'your personalized supplement kit')),
                    ],
                },
                urlButton('0', `${token}?to=dashboard`),
            ];
        } else if (status === 'SHIPPED') {
            const awb = order.trackingNumber?.trim();
            templateName = ORDER_SHIPPED_TEMPLATE;
            components = [
                {
                    type: 'body' as const,
                    parameters: [text(firstName), text(orderLabel), text(param(awb, 'We will share tracking soon'))],
                },
                // /api/track/{code} resolves an AWB or order id to the courier's tracking page.
                urlButton('0', awb || order.id),
                urlButton('1', `${token}?to=dashboard`),
            ];
        } else {
            templateName = ORDER_DELIVERED_TEMPLATE;
            components = [
                { type: 'body' as const, parameters: [text(firstName), text(orderLabel)] },
                urlButton('0', `${token}?to=day1`),
            ];
        }

        const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
            templateName,
            languageCode: 'en',
            // Ops usually has the chat open when they update an order; the customer still gets told.
            bypassAutomationPause: true,
            messageType: 'orderLifecycle',
            components,
        });
        if (!result.success) return;
        await recordAutomationEvent(conversationId, eventKey, { orderId: order.id, uvOrderId: order.uvOrderId });
    } catch (err) {
        logAppError('whatsapp.order_status', err, { userId, orderId, status });
    }
}

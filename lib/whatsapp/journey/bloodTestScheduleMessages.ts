/**
 * WhatsApp messages to the customer when an admin sets or changes the date on their blood test
 * (Admin → Blood Tests).
 *
 * Meta template: `blood_work_scheduled` (language: en) — already approved
 *   {{1}} first name, {{2}} date, {{3}} time window.
 *
 * Meta template: `blood_work_rescheduled` (language: en, category: utility) — to be created
 *   Hi {{1}}, your Uveraa blood test has been rescheduled to {{2}}, between {{3}}.
 *
 *   Please keep your phone nearby for the phlebotomist, and remember to fast for 12 hours before
 *   your sample (plain water is fine). If this time does not work for you, just reply here.
 */

import { prisma } from '@/lib/prisma/db';
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { fmtDate, fmtWindow } from '@/lib/whatsapp/journey/bloodTestReminder';
import { logAppError } from '@/lib/logging/appErrorLog';

export const BLOOD_TEST_BOOKED_TEMPLATE = 'blood_work_scheduled';
export const BLOOD_TEST_RESCHEDULED_TEMPLATE = 'blood_work_rescheduled';

async function send(userId: string, appointment: Date, templateName: string, eventKey: string) {
    try {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { name: true, phoneNumber: true, whatsappNumber: true },
        });
        const phone = user?.phoneNumber || user?.whatsappNumber;
        if (!phone) return;

        const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(phone);
        const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
            templateName,
            bypassAutomationPause: true,
            components: [
                {
                    type: 'body',
                    parameters: [
                        { type: 'text', text: user?.name?.trim().split(/\s+/)[0] || 'there' },
                        { type: 'text', text: fmtDate(appointment) },
                        { type: 'text', text: fmtWindow(appointment) },
                    ],
                },
            ],
        });
        if (result.success) await recordAutomationEvent(conversationId, eventKey);
    } catch (err) {
        logAppError('whatsapp.blood_test_schedule', err, { userId, templateName });
    }
}

/** First time a date is put on the booking. */
export const sendBloodTestBooked = (userId: string, appointment: Date) =>
    send(userId, appointment, BLOOD_TEST_BOOKED_TEMPLATE, 'phase2_booking_confirmed');

/** The date on an already-dated booking was changed. */
export const sendBloodTestRescheduled = (userId: string, appointment: Date) =>
    send(userId, appointment, BLOOD_TEST_RESCHEDULED_TEMPLATE, 'blood_test_rescheduled');

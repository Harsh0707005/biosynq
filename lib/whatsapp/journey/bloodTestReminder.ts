/**
 * The evening-before reminder for a booked home blood collection: from 8 PM IST the day before,
 * tell the customer their collection is tomorrow and how to prepare (fasting, biotin).
 *
 * It runs from the housekeeping tick
 * (every 15 minutes), so a booking made after 8 PM for the next morning is reminded on the next
 * tick instead of being missed. Each booking is reminded once per date.
 *
 * Meta template: `blood_test_tomorrow_reminder` (language: en, category: utility)
 *
 *   Hi {{1}}, your Uveraa blood test is scheduled for tomorrow, {{2}}, between {{3}}.
 *
 *   To get an accurate result:
 *   • Fast for 12 hours before your sample. Plain water is fine.
 *   • Do not take biotin (hair, skin and nail supplements) for 48 hours before the test.
 *   • Take your regular medicines unless your doctor has told you otherwise.
 *   • Keep your phone nearby so our team can reach you.
 *
 *   Questions? Just reply here.
 */

import { prisma } from '@/lib/prisma/db';
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { inFailureCooldown, recordSendFailure } from '@/lib/whatsapp/journey/sendCooldown';
import { logAppError } from '@/lib/logging/appErrorLog';
import { getIstClock, nextIstDateKey } from '@/lib/time/ist';

export const BLOOD_TEST_REMINDER_TEMPLATE = 'blood_test_tomorrow_reminder';
const SEND_FROM_HOUR_IST = 20;

export const fmtDate = (d: Date) =>
    d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });

const fmtTime = (d: Date) =>
    d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });

/** The collection happens within half an hour either side of the booked time. */
export function fmtWindow(d: Date): string {
    const half = 30 * 60 * 1000;
    return `${fmtTime(new Date(d.getTime() - half))} and ${fmtTime(new Date(d.getTime() + half))}`;
}

export async function runBloodTestReminders(
    now: Date = new Date(),
): Promise<{ processed: number; actions: string[] }> {
    const actions: string[] = [];
    if (getIstClock(now).hour < SEND_FROM_HOUR_IST) return { processed: 0, actions };

    const tomorrowKey = nextIstDateKey(now);
    // Bookings for tomorrow in IST fall inside this 48h range around now; the exact day is checked below.
    const reports = await prisma.bloodReport.findMany({
        where: {
            reportType: 'thyrocare',
            status: { in: ['scheduled', 'pending'] },
            appointmentDate: {
                gte: new Date(now.getTime() - 6 * 3600 * 1000),
                lte: new Date(now.getTime() + 48 * 3600 * 1000),
            },
        },
        select: {
            id: true,
            appointmentDate: true,
            requestedTime: true,
            user: { select: { name: true, phoneNumber: true, whatsappNumber: true } },
        },
    });

    for (const report of reports) {
        const appointment = report.appointmentDate;
        if (!appointment || getIstClock(appointment).dateKey !== tomorrowKey) continue;
        try {
            const phone = report.user.phoneNumber || report.user.whatsappNumber;
            if (!phone) continue;

            const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(phone);
            // Keyed by day as well, so a booking moved after its reminder went out is reminded again.
            const eventKey = `blood_test_tomorrow_reminder:${report.id}:${tomorrowKey}`;
            if (await hasAutomationEventFired(conversationId, eventKey)) continue;
            if (await inFailureCooldown(conversationId, eventKey)) continue;

            const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
                templateName: BLOOD_TEST_REMINDER_TEMPLATE,
                bypassAutomationPause: true,
                components: [
                    {
                        type: 'body',
                        parameters: [
                            { type: 'text', text: report.user.name?.trim().split(/\s+/)[0] || 'there' },
                            { type: 'text', text: fmtDate(appointment) },
                            // The window they picked, when we have it: older bookings stored the time in the wrong zone.
                            { type: 'text', text: report.requestedTime?.trim() ? report.requestedTime.replace(' - ', ' and ') : fmtWindow(appointment) },
                        ],
                    },
                ],
            });
            if (!result.success) {
                await recordSendFailure(conversationId, eventKey);
                continue;
            }
            await recordAutomationEvent(conversationId, eventKey);
            actions.push(`blood_test_reminder:${report.id.slice(-6)}`);
        } catch (err) {
            logAppError('whatsapp.blood_test_reminder', err, { reportId: report.id });
        }
    }
    return { processed: reports.length, actions };
}

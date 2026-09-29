import { prisma } from '@/lib/prisma/db';
import { buildPhoneCandidates } from '@/lib/whatsapp/phone';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { sendWhatsAppTemplateMessage, sendWhatsAppTextMessage } from '@/lib/whatsapp/sendWhatsapp';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { isAutomationPausedForConversation } from '@/lib/whatsapp/adminPresence';
import { logAppError } from '@/lib/logging/appErrorLog';
import { getIstClock } from '@/lib/time/ist';
import { generateMagicLink } from '@/lib/whatsapp/journey/magicLink';
import {
    ADHERENCE_MEDICINE_KEYS,
    CTX_AWAITING_WORKOUT_TIME,
    MEDICINE_REMINDER_TEMPLATE_LANGUAGE,
    MEDICINE_REMINDER_TEMPLATES,
    firstNameFromFullName,
} from '@/lib/whatsapp/medicineReminders/constants';
import { userHasPaidDeliveredKit } from '@/lib/whatsapp/medicineReminders/eligibility';
import { isMonth1CompletionDay, month1TrackerHasEnded } from '@/lib/whatsapp/medicineReminders/month1';
import { activeReminderSlotsForUser } from '@/lib/whatsapp/medicineReminders/activeSlots';
import type { TimingSlotId } from '@/lib/ops/skuOpsMeta';

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:medicineReminders:${tag}]`, JSON.stringify(data ?? {}));

async function resolveUserSendCtx(userId: string) {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
            id: true,
            name: true,
            phoneNumber: true,
            whatsappNumber: true,
            remindersEnabled: true,
            whatsappRemindersEnabled: true,
            workoutTime: true,
            day1StartDate: true,
        },
    });
    if (!user) return null;
    const phone = user.whatsappNumber || user.phoneNumber;
    if (!phone) return null;

    const candidates = buildPhoneCandidates(phone);
    let conv = await prisma.whatsAppConversation.findFirst({
        where: { waPhoneNumber: { in: candidates } },
        select: { id: true, waPhoneNumber: true, userId: true },
    });
    if (!conv) {
        const created = await getOrCreateConversationByPhone(candidates[0] || phone);
        conv = {
            id: created.id,
            waPhoneNumber: created.waPhoneNumber,
            userId: created.userId ?? null,
        };
    }
    if (conv.userId !== userId) {
        await prisma.whatsAppConversation.update({
            where: { id: conv.id },
            data: { userId },
        });
    }

    return {
        user,
        conversationId: conv.id,
        waPhoneNumber: conv.waPhoneNumber,
        firstName: firstNameFromFullName(user.name),
    };
}

/**
 * Template 1 — day-1 reminder opt-in. Fire-and-forget safe.
 * Deduped per user via automation event `medicine_day1_optin`.
 */
export async function sendDay1ReminderOptIn(userId: string): Promise<boolean> {
    try {
        const ctx = await resolveUserSendCtx(userId);
        if (!ctx) {
            log('optin_no_ctx', { userId });
            return false;
        }
        if (ctx.user.whatsappRemindersEnabled === false) {
            log('optin_skipped_master_off', { userId, conversationId: ctx.conversationId });
            return false;
        }
        if (!(await userHasPaidDeliveredKit(userId))) {
            log('optin_skipped_kit_not_delivered', { userId, conversationId: ctx.conversationId });
            return false;
        }
        if (await isAutomationPausedForConversation(ctx.conversationId)) {
            log('optin_paused', { userId, conversationId: ctx.conversationId });
            return false;
        }
        const eventKey = 'medicine_day1_optin';
        if (await hasAutomationEventFired(ctx.conversationId, eventKey)) {
            log('optin_already_sent', { userId, conversationId: ctx.conversationId });
            return false;
        }

        const result = await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: MEDICINE_REMINDER_TEMPLATES.DAY1_OPTIN,
            languageCode: MEDICINE_REMINDER_TEMPLATE_LANGUAGE,
            messageType: 'medicineReminder',
            components: [
                {
                    type: 'body',
                    parameters: [{ type: 'text', text: ctx.firstName }],
                },
            ],
        });

        if (!result.success) {
            log('optin_send_failed', { userId, error: result.error });
            return false;
        }

        await recordAutomationEvent(ctx.conversationId, eventKey, { userId });
        log('optin_sent', { userId, conversationId: ctx.conversationId });
        return true;
    } catch (err) {
        logAppError('whatsapp.medicineReminders.day1_optin', err, { userId });
        return false;
    }
}

/** Ask for workout time inside the open 24h customer-care window after opt-in. */
export async function askForWorkoutTime(waPhoneNumber: string, conversationId: string): Promise<void> {
    const conv = await prisma.whatsAppConversation.findUnique({
        where: { id: conversationId },
        select: { context: true },
    });
    const prev = (conv?.context && typeof conv.context === 'object' ? conv.context : {}) as Record<
        string,
        unknown
    >;
    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: { context: { ...prev, [CTX_AWAITING_WORKOUT_TIME]: true } },
    });
    await sendWhatsAppTextMessage(
        waPhoneNumber,
        "Great — reminders are on. 💪\n\nWhat time do you usually work out? (e.g. 6:30 PM or 18:30)\n\nWe'll use that for your During Workout and After Workout reminders.\n\n— Team Uveraa",
        false,
        { messageType: 'medicineReminder' },
    );
}

/**
 * Day 30 — Month 1 is complete, so dose reminders are off.
 * Deduped once per Day 1 start. Includes a login link to pick the next start day.
 */
export async function sendMonth1CompleteNotice(userId: string): Promise<boolean> {
    try {
        const ctx = await resolveUserSendCtx(userId);
        if (!ctx) return false;
        if (ctx.user.whatsappRemindersEnabled === false) return false;
        if (!ctx.user.day1StartDate || !isMonth1CompletionDay(ctx.user.day1StartDate)) {
            log('month1_complete_skipped_not_day30', { userId });
            return false;
        }
        if (!(await userHasPaidDeliveredKit(userId))) {
            log('month1_complete_skipped_kit_not_delivered', { userId });
            return false;
        }
        if (await isAutomationPausedForConversation(ctx.conversationId)) return false;

        const startKey = getIstClock(ctx.user.day1StartDate).dateKey;
        const eventKey = `medicine_month1_complete:${startKey}`;
        if (await hasAutomationEventFired(ctx.conversationId, eventKey)) return false;

        const token = await generateMagicLink(ctx.waPhoneNumber, ctx.conversationId);
        const result = await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: MEDICINE_REMINDER_TEMPLATES.MONTH1_COMPLETE,
            languageCode: MEDICINE_REMINDER_TEMPLATE_LANGUAGE,
            messageType: 'medicineReminder',
            components: [
                {
                    type: 'body',
                    parameters: [{ type: 'text', text: ctx.firstName }],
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
            log('month1_complete_send_failed', { userId, error: result.error });
            return false;
        }

        await recordAutomationEvent(ctx.conversationId, eventKey, { userId, startKey });
        log('month1_complete_sent', { userId, startKey });
        return true;
    } catch (err) {
        logAppError('whatsapp.medicineReminders.month1_complete', err, { userId });
        return false;
    }
}

/**
 * Template 2 — timed slot reminder. Deduped per conversation/slot/dateKey.
 */
export async function sendSlotMedicineReminder(
    userId: string,
    slotLabel: string,
    slotId: string,
    dateKey: string
): Promise<boolean> {
    try {
        const ctx = await resolveUserSendCtx(userId);
        if (!ctx) return false;
        if (ctx.user.whatsappRemindersEnabled === false) return false;
        if (month1TrackerHasEnded(ctx.user.day1StartDate)) {
            log('slot_skipped_month1_ended', { userId, slotId, dateKey });
            return false;
        }
        if (!(await userHasPaidDeliveredKit(userId))) {
            log('slot_skipped_kit_not_delivered', { userId, slotId, dateKey });
            return false;
        }
        if (await isAutomationPausedForConversation(ctx.conversationId)) return false;

        // The tick already filters on this, but the check lives here too so no caller can
        // remind someone about a slot their kit does not contain.
        const activeSlots = await activeReminderSlotsForUser(userId);
        if (!activeSlots || !activeSlots.has(slotId as TimingSlotId)) {
            log('slot_skipped_not_in_stack', { userId, slotId, dateKey });
            return false;
        }

        const eventKey = `medicine_slot:${slotId}:${dateKey}`;
        if (await hasAutomationEventFired(ctx.conversationId, eventKey)) return false;

        const result = await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: MEDICINE_REMINDER_TEMPLATES.SLOT_REMINDER,
            languageCode: MEDICINE_REMINDER_TEMPLATE_LANGUAGE,
            messageType: 'medicineReminder',
            components: [
                {
                    type: 'body',
                    parameters: [
                        { type: 'text', text: ctx.firstName },
                        { type: 'text', text: slotLabel },
                    ],
                },
            ],
        });

        if (!result.success) {
            log('slot_send_failed', { userId, slotId, dateKey, error: result.error });
            return false;
        }

        await recordAutomationEvent(ctx.conversationId, eventKey, { userId, slotId, slotLabel, dateKey });
        log('slot_sent', { userId, slotId, slotLabel, dateKey });
        return true;
    } catch (err) {
        logAppError('whatsapp.medicineReminders.slot', err, { userId, slotId, dateKey });
        return false;
    }
}

/**
 * Template 3 — end-of-day adherence. Creates/ensures a pending DailyAdherence row.
 */
export async function sendDayEndAdherencePrompt(userId: string, dateKey?: string): Promise<boolean> {
    try {
        const day = dateKey ?? getIstClock().dateKey;
        const ctx = await resolveUserSendCtx(userId);
        if (!ctx) return false;
        if (ctx.user.whatsappRemindersEnabled === false) return false;
        if (month1TrackerHasEnded(ctx.user.day1StartDate)) {
            log('day_end_skipped_month1_ended', { userId, dateKey: day });
            return false;
        }
        if (!(await userHasPaidDeliveredKit(userId))) {
            log('day_end_skipped_kit_not_delivered', { userId, dateKey: day });
            return false;
        }
        if (await isAutomationPausedForConversation(ctx.conversationId)) return false;

        const eventKey = `medicine_day_end:${day}`;
        if (await hasAutomationEventFired(ctx.conversationId, eventKey)) return false;

        const result = await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: MEDICINE_REMINDER_TEMPLATES.DAY_END_ADHERENCE,
            languageCode: MEDICINE_REMINDER_TEMPLATE_LANGUAGE,
            messageType: 'medicineReminder',
            components: [
                {
                    type: 'body',
                    parameters: [{ type: 'text', text: ctx.firstName }],
                },
            ],
        });

        if (!result.success) {
            log('day_end_send_failed', { userId, dateKey: day, error: result.error });
            return false;
        }

        await prisma.dailyAdherence.upsert({
            where: { userId_dateKey: { userId, dateKey: day } },
            create: {
                userId,
                dateKey: day,
                status: 'pending',
                scheduledKeys: ADHERENCE_MEDICINE_KEYS,
                missedKeys: [],
                adherencePromptSentAt: new Date(),
            },
            update: {
                adherencePromptSentAt: new Date(),
                scheduledKeys: ADHERENCE_MEDICINE_KEYS,
            },
        });

        await recordAutomationEvent(ctx.conversationId, eventKey, { userId, dateKey: day });
        log('day_end_sent', { userId, dateKey: day });
        return true;
    } catch (err) {
        logAppError('whatsapp.medicineReminders.day_end', err, { userId, dateKey });
        return false;
    }
}

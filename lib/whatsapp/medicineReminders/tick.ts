import { prisma } from '@/lib/prisma/db';
import { getIstClock, isWithinIstWindow, hhmmToMinutes } from '@/lib/time/ist';
import { logAppError } from '@/lib/logging/appErrorLog';
import {
    AFTER_WORKOUT_OFFSET_MINUTES,
    DAY_END_ADHERENCE_TIME_IST,
    MONTH1_COMPLETE_NOTICE_FROM_IST,
    REMINDER_SLOTS,
} from '@/lib/whatsapp/medicineReminders/constants';
import { paidDeliveredKitOrderWhere } from '@/lib/whatsapp/medicineReminders/eligibility';
import {
    sendDayEndAdherencePrompt,
    sendMonth1CompleteNotice,
    sendSlotMedicineReminder,
} from '@/lib/whatsapp/medicineReminders/messages';
import { finalizePendingAdherenceDefaults } from '@/lib/whatsapp/medicineReminders/adherence';
import { activeReminderSlotsForUser } from '@/lib/whatsapp/medicineReminders/activeSlots';
import { isMonth1CompletionDay, month1TrackerHasEnded } from '@/lib/whatsapp/medicineReminders/month1';

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:medicineReminders:tick:${tag}]`, JSON.stringify(data ?? {}));

function addMinutesToHHMM(hhmm: string, addMinutes: number): string | null {
    const base = hhmmToMinutes(hhmm);
    if (base === null) return null;
    const total = (base + addMinutes + 24 * 60) % (24 * 60);
    const h = Math.floor(total / 60);
    const m = total % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Timed medicine reminders (Template 2) + end-of-day adherence (Template 3).
 * Recipients: reminders switch on, and a paid kit marked delivered.
 * Day 1 on the tracker is not required — people often have the kit and the
 * Account toggle on without ever tapping "start Day 1".
 * On day 30 a one-time completion notice goes out (from 09:00 IST, then any later tick that day)
 * and dose reminders stop. They stay off after that.
 * All windows evaluated in Asia/Kolkata. Safe to call every 15 minutes.
 */
export async function runMedicineRemindersTick(
    now: Date = new Date()
): Promise<{ processed: number; actions: string[] }> {
    const actions: string[] = [];
    const clock = getIstClock(now);

    // Roll forward any pending end-of-day replies from prior IST days.
    try {
        const finalized = await finalizePendingAdherenceDefaults(now);
        if (finalized > 0) {
            actions.push(`finalize_defaults:${finalized}`);
            log('finalized_defaults', { count: finalized, today: clock.dateKey });
        }
    } catch (err) {
        logAppError('whatsapp.medicineReminders.tick.finalize', err);
    }

    const users = await prisma.user.findMany({
        where: {
            // The dashboard Account switch is the single source of truth. `remindersEnabled`
            // (Template 1 button) is no longer required: users who never received or never
            // tapped the WhatsApp opt-in were silently getting nothing even with the switch on.
            whatsappRemindersEnabled: { not: false },
            // IPD release / Day 1 tap is not enough — only users who paid for a kit and
            // have it delivered should get supplement dose reminders.
            orders: { some: paidDeliveredKitOrderWhere },
        },
        select: {
            id: true,
            workoutTime: true,
            day1StartDate: true,
        },
    });

    if (users.length === 0) {
        log('no_opted_in_users', { dateKey: clock.dateKey, ist: `${clock.hour}:${clock.minute}` });
        return { processed: 0, actions };
    }

    log('processing', {
        count: users.length,
        dateKey: clock.dateKey,
        istMinutes: clock.minutesSinceMidnight,
    });

    for (const user of users) {
        try {
            const noticeFrom = hhmmToMinutes(MONTH1_COMPLETE_NOTICE_FROM_IST);
            if (
                isMonth1CompletionDay(user.day1StartDate, now) &&
                noticeFrom !== null &&
                clock.minutesSinceMidnight >= noticeFrom
            ) {
                const sent = await sendMonth1CompleteNotice(user.id);
                if (sent) {
                    actions.push(`month1_complete:${user.id.slice(-6)}`);
                }
            }

            if (month1TrackerHasEnded(user.day1StartDate, now)) {
                log('month1_ended_skipping', { userId: user.id, dateKey: clock.dateKey });
                continue;
            }

            // Only remind for slots this user's delivered kit actually contains. Null means
            // the stack could not be resolved, in which case nothing is sent rather than
            // falling back to reminding them about everything.
            const activeSlots = await activeReminderSlotsForUser(user.id);
            if (!activeSlots) {
                log('slots_unresolved_skipping', { userId: user.id, dateKey: clock.dateKey });
                continue;
            }

            for (const slot of REMINDER_SLOTS) {
                if (!activeSlots.has(slot.slotId)) continue;

                let targetHHMM: string | null = slot.fixedTimeIst;
                if (slot.usesWorkoutTime) {
                    if (!user.workoutTime || hhmmToMinutes(user.workoutTime) === null) {
                        continue;
                    }
                    if (slot.slotId === 'POST_WORKOUT') {
                        targetHHMM = addMinutesToHHMM(user.workoutTime, AFTER_WORKOUT_OFFSET_MINUTES);
                    } else {
                        targetHHMM = user.workoutTime;
                    }
                }
                if (!targetHHMM || !isWithinIstWindow(targetHHMM, 15, now)) continue;

                const sent = await sendSlotMedicineReminder(
                    user.id,
                    slot.slotLabel,
                    slot.slotId,
                    clock.dateKey
                );
                if (sent) {
                    actions.push(`slot:${slot.slotId}:${user.id.slice(-6)}`);
                }
            }

            if (isWithinIstWindow(DAY_END_ADHERENCE_TIME_IST, 15, now)) {
                const sent = await sendDayEndAdherencePrompt(user.id, clock.dateKey);
                if (sent) {
                    actions.push(`day_end:${user.id.slice(-6)}`);
                }
            }
        } catch (err) {
            logAppError('whatsapp.medicineReminders.tick.user', err, { userId: user.id });
        }
    }

    return { processed: users.length, actions };
}

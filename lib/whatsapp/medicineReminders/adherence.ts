import { prisma } from '@/lib/prisma/db';
import { getIstClock } from '@/lib/time/ist';
import { adherenceMedicineKeysForUser } from '@/lib/whatsapp/medicineReminders/activeSlots';
import {
    ADHERENCE_MEDICINE_KEYS,
    medicineByKey,
    type AdherenceMedicineKey,
} from '@/lib/whatsapp/medicineReminders/constants';
import { logAppError } from '@/lib/logging/appErrorLog';

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:medicineReminders:adherence:${tag}]`, JSON.stringify(data ?? {}));

function asStringArray(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value.filter((v): v is string => typeof v === 'string');
}

/**
 * Record a medicine the user tapped as missed on the end-of-day prompt.
 * Does not finalize — remaining medicines stay assumed-taken until finalization
 * (or next-day default). Multiple taps accumulate.
 */
export async function recordMissedMedicineFromReply(
    userId: string,
    medicineKey: AdherenceMedicineKey,
    dateKey?: string
): Promise<{ dateKey: string; missedKeys: string[] }> {
    const day = dateKey ?? getIstClock().dateKey;
    const med = medicineByKey(medicineKey);
    if (!med) throw new Error(`Unknown medicine key: ${medicineKey}`);

    const existing = await prisma.dailyAdherence.findUnique({
        where: { userId_dateKey: { userId, dateKey: day } },
    });

    const prevMissed = asStringArray(existing?.missedKeys);
    const missedKeys = prevMissed.includes(medicineKey) ? prevMissed : [...prevMissed, medicineKey];

    await prisma.dailyAdherence.upsert({
        where: { userId_dateKey: { userId, dateKey: day } },
        create: {
            userId,
            dateKey: day,
            status: 'pending',
            // Only what this user actually takes. Recording the full fixed list marked
            // supplements they were never prescribed as taken on finalize.
            scheduledKeys: (await adherenceMedicineKeysForUser(userId)) ?? [medicineKey],
            missedKeys,
            adherencePromptSentAt: new Date(),
        },
        update: {
            missedKeys,
            // Keep pending until explicit finalize / next-day default so more taps can accumulate.
            status: existing?.status === 'finalized' ? 'finalized' : 'pending',
        },
    });

    // Upsert per-medicine missed log immediately so dashboard can reflect partial replies.
    const dayStart = new Date(`${day}T00:00:00+05:30`);
    const existingLog = await prisma.supplementLog.findFirst({
        where: { userId, dateKey: day, medicineKey },
    });
    if (existingLog) {
        await prisma.supplementLog.update({
            where: { id: existingLog.id },
            data: { status: 'missed', skuCode: med.skuCode, takenAt: dayStart },
        });
    } else {
        await prisma.supplementLog.create({
            data: {
                userId,
                dateKey: day,
                medicineKey,
                skuCode: med.skuCode,
                status: 'missed',
                takenAt: dayStart,
            },
        });
    }

    log('missed_recorded', { userId, dateKey: day, medicineKey, missedKeys });
    return { dateKey: day, missedKeys };
}

/**
 * Finalize a day's adherence:
 * - missedKeys → missed
 * - all other scheduledKeys → taken
 * If missedKeys empty → 100% adherence.
 */
export async function finalizeDailyAdherence(
    userId: string,
    dateKey: string,
    options?: { missedKeys?: string[]; reason?: string }
): Promise<void> {
    try {
        const row = await prisma.dailyAdherence.findUnique({
            where: { userId_dateKey: { userId, dateKey } },
        });

        if (row?.status === 'finalized') {
            log('already_finalized', { userId, dateKey });
            return;
        }

        const scheduled = asStringArray(row?.scheduledKeys);
        // Never fall back to the full fixed list: that is what logged supplements the user
        // does not have. If their stack cannot be resolved, finalize nothing.
        const scheduledKeys = (
            scheduled.length > 0 ? scheduled : ((await adherenceMedicineKeysForUser(userId)) ?? [])
        ) as string[];
        if (scheduledKeys.length === 0) {
            log('no_scheduled_medicines_skipping', { userId, dateKey });
            return;
        }
        const missedKeys = options?.missedKeys ?? asStringArray(row?.missedKeys);
        const missedSet = new Set(missedKeys);
        const dayStart = new Date(`${dateKey}T00:00:00+05:30`);

        for (const key of scheduledKeys) {
            const med = medicineByKey(key);
            const status = missedSet.has(key) ? 'missed' : 'taken';
            const existingLog = await prisma.supplementLog.findFirst({
                where: { userId, dateKey, medicineKey: key },
            });
            if (existingLog) {
                await prisma.supplementLog.update({
                    where: { id: existingLog.id },
                    data: {
                        status,
                        skuCode: med?.skuCode ?? existingLog.skuCode,
                        takenAt: dayStart,
                    },
                });
            } else {
                await prisma.supplementLog.create({
                    data: {
                        userId,
                        dateKey,
                        medicineKey: key,
                        skuCode: med?.skuCode ?? null,
                        status,
                        takenAt: dayStart,
                    },
                });
            }
        }

        // Legacy whole-day marker for dashboard streak/calendar when fully taken.
        if (missedKeys.length === 0) {
            const legacy = await prisma.supplementLog.findFirst({
                where: {
                    userId,
                    medicineKey: null,
                    takenAt: {
                        gte: dayStart,
                        lt: new Date(`${dateKey}T23:59:59.999+05:30`),
                    },
                },
            });
            if (!legacy) {
                await prisma.supplementLog.create({
                    data: {
                        userId,
                        dateKey,
                        takenAt: dayStart,
                        status: 'taken',
                    },
                });
            }
        }

        await prisma.dailyAdherence.upsert({
            where: { userId_dateKey: { userId, dateKey } },
            create: {
                userId,
                dateKey,
                status: 'finalized',
                scheduledKeys,
                missedKeys,
                finalizedAt: new Date(),
            },
            update: {
                status: 'finalized',
                missedKeys,
                scheduledKeys,
                finalizedAt: new Date(),
            },
        });

        log('finalized', {
            userId,
            dateKey,
            missedCount: missedKeys.length,
            reason: options?.reason ?? 'explicit',
        });
    } catch (err) {
        logAppError('whatsapp.medicineReminders.finalize', err, { userId, dateKey });
    }
}

/**
 * Default 100% adherence for any still-pending days before today (IST).
 * Called from the medicine reminders tick.
 */
export async function finalizePendingAdherenceDefaults(now: Date = new Date()): Promise<number> {
    const today = getIstClock(now).dateKey;
    const pending = await prisma.dailyAdherence.findMany({
        where: {
            status: 'pending',
            dateKey: { lt: today },
        },
        select: { userId: true, dateKey: true, missedKeys: true },
        take: 500,
    });

    for (const row of pending) {
        const missed = asStringArray(row.missedKeys);
        await finalizeDailyAdherence(row.userId, row.dateKey, {
            missedKeys: missed,
            reason: missed.length === 0 ? 'default_100_percent' : 'next_day_with_selections',
        });
    }

    return pending.length;
}

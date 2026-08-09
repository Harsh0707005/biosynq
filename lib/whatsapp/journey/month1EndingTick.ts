import { prisma } from '@/lib/prisma/db';
import { KIT_MONTH_DAYS } from '@/lib/stack-generation/stackDuration';
import { notifyAdminsMonth1Ending } from '@/lib/whatsapp/journey/adminMessages';
import { logAppError } from '@/lib/logging/appErrorLog';

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:month1-ending:tick:${tag}]`, JSON.stringify(data ?? {}));

function startOfDay(d: Date): Date {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
}

function formatEndsOn(date: Date): string {
    return date.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
}

/**
 * Admin alerts when Month 1 (first 30-day tracker cycle from `User.day1StartDate`)
 * is about to end:
 *   - 8 days before end → cycle day 22 window (daysLeft 6–8)
 *   - 5 days before end → cycle day 25 window (daysLeft 1–5)
 *
 * Only the first cycle is considered (no wrap / Month 2). Each alert fires once per user.
 */
export async function runMonth1EndingTick(): Promise<{ processed: number; actions: string[] }> {
    const actions: string[] = [];
    const today = startOfDay(new Date());

    // Candidates: started Month 1, still inside first cycle, missing at least one alert.
    // day1StartDate between (today - 29d) and (today - 21d) covers daysLeft 1..8.
    const earliestStart = new Date(today);
    earliestStart.setDate(earliestStart.getDate() - (KIT_MONTH_DAYS - 1));
    const latestStartForAlert = new Date(today);
    latestStartForAlert.setDate(latestStartForAlert.getDate() - 21);

    const users = await prisma.user.findMany({
        where: {
            day1StartDate: {
                not: null,
                gte: earliestStart,
                lte: latestStartForAlert,
            },
            OR: [{ month1EndingD8NotifiedAt: null }, { month1EndingD5NotifiedAt: null }],
        },
        select: {
            id: true,
            name: true,
            phoneNumber: true,
            whatsappNumber: true,
            uvPatientId: true,
            day1StartDate: true,
            month1EndingD8NotifiedAt: true,
            month1EndingD5NotifiedAt: true,
        },
    });

    if (users.length === 0) {
        log('no_candidates', {});
        return { processed: 0, actions };
    }

    log('processing', { count: users.length });

    for (const user of users) {
        if (!user.day1StartDate) continue;

        try {
            const start = startOfDay(user.day1StartDate);
            const diffDays = Math.floor((today.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));

            // Month 1 only (diffDays 0..29). Outside this range should already be filtered.
            if (diffDays < 0 || diffDays >= KIT_MONTH_DAYS) continue;

            const currentCycleDay = diffDays + 1;
            const daysLeft = KIT_MONTH_DAYS - currentCycleDay;
            if (daysLeft < 1) continue;

            const endsOnDate = new Date(start);
            endsOnDate.setDate(endsOnDate.getDate() + (KIT_MONTH_DAYS - 1));

            const details = {
                userId: user.id,
                patientName: user.name?.trim() || 'Unknown patient',
                patientPhone: user.whatsappNumber || user.phoneNumber || null,
                daysLeft,
                endsOn: formatEndsOn(endsOnDate),
                patientId: user.uvPatientId,
            };

            // 8-day window: daysLeft 6–8 (exact day is 8; catch-up until d5 window).
            if (!user.month1EndingD8NotifiedAt && daysLeft <= 8 && daysLeft > 5) {
                await notifyAdminsMonth1Ending(details);
                await prisma.user.update({
                    where: { id: user.id },
                    data: { month1EndingD8NotifiedAt: new Date() },
                });
                actions.push(`month1_d8:${user.id.slice(-6)}:${daysLeft}`);
                log('d8_sent', { userId: user.id, daysLeft, endsOn: details.endsOn });
            }

            // 5-day window: daysLeft 1–5 (exact day is 5; catch-up until cycle end).
            if (!user.month1EndingD5NotifiedAt && daysLeft <= 5 && daysLeft >= 1) {
                await notifyAdminsMonth1Ending(details);
                await prisma.user.update({
                    where: { id: user.id },
                    data: { month1EndingD5NotifiedAt: new Date() },
                });
                actions.push(`month1_d5:${user.id.slice(-6)}:${daysLeft}`);
                log('d5_sent', { userId: user.id, daysLeft, endsOn: details.endsOn });
            }
        } catch (err) {
            logAppError('whatsapp.month1_ending_tick', err, { userId: user.id });
        }
    }

    return { processed: users.length, actions };
}

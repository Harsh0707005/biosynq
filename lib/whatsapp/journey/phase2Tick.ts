import { prisma } from '@/lib/prisma/db';
import {
    sendPhase2BiotinAdvisory,
    sendPhase2MorningReminder,
    sendPhase2ResultsDelayed,
} from '@/lib/whatsapp/journey/phase2Messages';
import { hasAutomationEventFired } from '@/lib/whatsapp/journey/automationEvents';
import { logAppError } from '@/lib/logging/appErrorLog';
import { isAutomationPausedForConversation } from '@/lib/whatsapp/adminPresence';
import { getIstClock } from '@/lib/time/ist';

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:phase2:tick:${tag}]`, JSON.stringify(data ?? {}));

function hoursUntil(d: Date): number {
    return (d.getTime() - Date.now()) / 3_600_000;
}

function hoursSince(d: Date): number {
    return (Date.now() - d.getTime()) / 3_600_000;
}

function isToday(d: Date): boolean {
    const now = new Date();
    return (
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
    );
}

export async function runPhase2Tick(): Promise<{ processed: number; actions: string[] }> {
    const actions: string[] = [];

    // All active phase-2 conversations with a linked userId.
    const phase2Convs = await prisma.whatsAppConversation.findMany({
        where: { phase: 2, userId: { not: null } },
        select: { id: true, userId: true },
    });

    if (phase2Convs.length === 0) {
        log('no_phase2_conversations', {});
        return { processed: 0, actions };
    }

    const userIds = phase2Convs.map(c => c.userId as string);

    // Blood reports that are still scheduled or sample_collected for these users.
    const reports = await prisma.bloodReport.findMany({
        where: {
            userId: { in: userIds },
            status: { in: ['scheduled', 'sample_collected'] },
        },
        select: { id: true, userId: true, status: true, appointmentDate: true, sampleCollectedAt: true },
    });

    log('reports_found', { count: reports.length });

    for (const report of reports) {
        const userId = report.userId;
        const conv = phase2Convs.find(c => c.userId === userId);
        if (!conv) continue;
        if (await isAutomationPausedForConversation(conv.id)) {
            log('automation_paused', { conversationId: conv.id });
            continue;
        }

        try {
            // Biotin advisory — fire 23-25h before appointment (within a 2h window).
            if (report.appointmentDate) {
                const h = hoursUntil(report.appointmentDate);
                if (h >= 23 && h <= 25) {
                    if (!(await hasAutomationEventFired(conv.id, 'phase2_biotin_advisory'))) {
                        await sendPhase2BiotinAdvisory(userId);
                        actions.push(`biotin_advisory:${userId.slice(-6)}`);
                        log('biotin_advisory_triggered', { userId, hoursUntilAppt: h.toFixed(1) });
                    }
                }

                // Morning reminder — fire on appointment day between 7:00–7:59 AM IST.
                if (isToday(report.appointmentDate)) {
                    const nowHourIST = getIstClock().hour;
                    if (nowHourIST === 7) {
                        if (!(await hasAutomationEventFired(conv.id, 'phase2_morning_reminder'))) {
                            await sendPhase2MorningReminder(userId);
                            actions.push(`morning_reminder:${userId.slice(-6)}`);
                            log('morning_reminder_triggered', { userId });
                        }
                    }
                }
            }

            // Results delayed — fire 10h after sample collection if still no results.
            if (report.status === 'sample_collected' && report.sampleCollectedAt) {
                const h = hoursSince(report.sampleCollectedAt);
                if (h >= 10) {
                    if (!(await hasAutomationEventFired(conv.id, 'phase2_results_delayed'))) {
                        await sendPhase2ResultsDelayed(userId);
                        actions.push(`results_delayed:${userId.slice(-6)}`);
                        log('results_delayed_triggered', { userId, hoursSinceSample: h.toFixed(1) });
                    }
                }
            }
        } catch (err) {
            logAppError('whatsapp.phase2.tick', err, { userId, reportId: report.id });
        }
    }

    log('tick_done', { processed: reports.length, actions });
    return { processed: reports.length, actions };
}

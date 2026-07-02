import { prisma } from '@/lib/prisma/db';
import { buildPhoneCandidates } from '@/lib/whatsapp/phone';
import { sendWhatsAppTextMessage, sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { logAppError } from '@/lib/logging/appErrorLog';

// Meta template ID: 1232231005578031
const BLOOD_WORK_UPLOADED_TEMPLATE_NAME = 'blood_work_uploaded';

// Meta template ID: 946309435128670
const BLOOD_WORK_SCHEDULED_TEMPLATE_NAME = 'blood_work_scheduled';

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:phase2:${tag}]`, JSON.stringify(data ?? {}));

async function resolveConv(userId: string) {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { phoneNumber: true, whatsappNumber: true, name: true },
    });
    const phone = user?.phoneNumber || user?.whatsappNumber;
    if (!phone) return null;

    const candidates = buildPhoneCandidates(phone);
    const conv = await prisma.whatsAppConversation.findFirst({
        where: { waPhoneNumber: { in: candidates } },
        select: { id: true, waPhoneNumber: true },
    });
    if (!conv) return null;

    return { conversationId: conv.id, waPhoneNumber: conv.waPhoneNumber, name: user?.name ?? 'there' };
}

function fmtDate(d: Date): string {
    return d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
}

function fmtTimeWindow(d: Date): string {
    const minus30 = new Date(d.getTime() - 30 * 60 * 1000);
    const plus30  = new Date(d.getTime() + 30 * 60 * 1000);
    const fmt = (x: Date) => x.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
    return `${fmt(minus30)} – ${fmt(plus30)}`;
}

export async function sendPhase2BookingConfirmation(userId: string, appointmentDate: Date) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) { log('no_conv', { userId }); return; }
        if (await hasAutomationEventFired(ctx.conversationId, 'phase2_booking_confirmed')) return;

        await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: BLOOD_WORK_SCHEDULED_TEMPLATE_NAME,
            components: [
                {
                    type: 'body',
                    parameters: [
                        { type: 'text', text: ctx.name },
                        { type: 'text', text: fmtDate(appointmentDate) },
                        { type: 'text', text: fmtTimeWindow(appointmentDate) },
                    ],
                },
            ],
        });
        await recordAutomationEvent(ctx.conversationId, 'phase2_booking_confirmed');
        log('sent', { event: 'booking_confirmed', userId });
    } catch (err) {
        logAppError('whatsapp.phase2.booking_confirmed', err, { userId });
    }
}

export async function sendPhase2BiotinAdvisory(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase2_biotin_advisory')) return;

        await sendWhatsAppTextMessage(ctx.waPhoneNumber,
            `⚠️ Quick reminder before tomorrow's blood test:\n\n` +
            `If you take any Biotin supplement — common in hair, skin, or nail vitamins — please pause it for 72 hours before your sample is taken.\n\n` +
            `It can affect how your TSH and Vitamin D results read.\n` +
            `Everything else — continue normally. 💚`
        );
        await recordAutomationEvent(ctx.conversationId, 'phase2_biotin_advisory');
        log('sent', { event: 'biotin_advisory', userId });
    } catch (err) {
        logAppError('whatsapp.phase2.biotin_advisory', err, { userId });
    }
}

export async function sendPhase2MorningReminder(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase2_morning_reminder')) return;

        await sendWhatsAppTextMessage(ctx.waPhoneNumber,
            `☀️ Good morning — blood collection is today.\n\n` +
            `💧 Stay hydrated, eat normally (no fasting).\n` +
            `📞 Keep your phone handy — agent calls 30 min before arriving.`
        );
        await recordAutomationEvent(ctx.conversationId, 'phase2_morning_reminder');
        log('sent', { event: 'morning_reminder', userId });
    } catch (err) {
        logAppError('whatsapp.phase2.morning_reminder', err, { userId });
    }
}

export async function sendPhase2SampleCollected(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase2_sample_collected')) return;

        await sendWhatsAppTextMessage(ctx.waPhoneNumber,
            `✅ Sample collected.\n\n` +
            `🩸 Results expected in 7-10 hours.\n` +
            `We'll message you here the moment they arrive.`
        );
        await recordAutomationEvent(ctx.conversationId, 'phase2_sample_collected');
        log('sent', { event: 'sample_collected', userId });
    } catch (err) {
        logAppError('whatsapp.phase2.sample_collected', err, { userId });
    }
}

export async function sendBloodWorkUploaded(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) { log('no_conv', { userId }); return; }
        if (await hasAutomationEventFired(ctx.conversationId, 'blood_work_uploaded')) return;

        await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: BLOOD_WORK_UPLOADED_TEMPLATE_NAME,
            components: [{ type: 'body', parameters: [{ type: 'text', text: ctx.name }] }],
        });
        await recordAutomationEvent(ctx.conversationId, 'blood_work_uploaded');
        log('sent', { event: 'blood_work_uploaded', userId });
    } catch (err) {
        logAppError('whatsapp.phase2.blood_work_uploaded', err, { userId });
    }
}

export async function sendPhase2ResultsDelayed(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase2_results_delayed')) return;

        await sendWhatsAppTextMessage(ctx.waPhoneNumber,
            `⏱️ Results are taking slightly longer than usual — lab processing can run to 12 hours.\n\n` +
            `Still on track. We'll notify you the moment they arrive.`
        );
        await recordAutomationEvent(ctx.conversationId, 'phase2_results_delayed');
        log('sent', { event: 'results_delayed', userId });
    } catch (err) {
        logAppError('whatsapp.phase2.results_delayed', err, { userId });
    }
}

export async function sendPhase2ResultsReceived(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase2_results_received')) return;

        await sendWhatsAppTextMessage(ctx.waPhoneNumber,
            `🩸 Your blood results are in.\n\n` +
            `👨‍⚕️ Clinical review underway.\n` +
            `Plan ready within 24 hours.`
        );

        await prisma.whatsAppConversation.update({
            where: { id: ctx.conversationId },
            data: { phase: 3, phaseEnteredAt: new Date() },
        });

        await recordAutomationEvent(ctx.conversationId, 'phase2_results_received');
        log('sent', { event: 'results_received', userId, phaseNow: 3 });
    } catch (err) {
        logAppError('whatsapp.phase2.results_received', err, { userId });
    }
}

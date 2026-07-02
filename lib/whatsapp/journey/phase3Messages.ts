import { prisma } from '@/lib/prisma/db';
import { buildPhoneCandidates } from '@/lib/whatsapp/phone';
import { sendWhatsAppTextMessage, sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { generateMagicLink } from '@/lib/whatsapp/journey/magicLink';
import { logAppError } from '@/lib/logging/appErrorLog';

const BASE_URL = (process.env.NEXTAUTH_URL ?? 'https://uveraa.com').replace(/\/$/, '');
const REPORT_LINK = `${BASE_URL}/funnel/48h`;

// Meta template ID: 1745194189975504
const USER_REPORT_GENERATED_TEMPLATE_NAME = 'user_report_generated';

// Meta template ID: 992713006926728
const PAYMENT_TEMPLATE_NAME = 'payment_template';

// Meta template ID: 1537771427903144
const PAYMENT_TEMPLATE_FOLLOW_UP_NAME = 'payment_template_follow_up';

const log = (tag: string, data?: Record<string, unknown>) =>
    console.log(`[whatsapp:phase3:${tag}]`, JSON.stringify(data ?? {}));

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

/** Pull bodyScore + topDeficiency from the user's latest ADMIN_APPROVED IPD. */
async function getIpdSummary(userId: string): Promise<{
    bodyScore: number;
    topDeficiency: string;
    priceInr: number | null;
}> {
    const ipd = await prisma.iPD.findFirst({
        where: { userId, state: 'ADMIN_APPROVED' },
        orderBy: { version: 'desc' },
        select: { bodyScores: true, clinicalEvaluation: true, pricing: true },
    });

    const bs = (ipd?.bodyScores ?? {}) as Record<string, unknown>;
    const bodyScore = Math.round(
        Number((bs.bodyScore ?? bs.overallScore) || 0)
    );

    const ce = (ipd?.clinicalEvaluation ?? {}) as Record<string, unknown>;
    const stack = (ce.stack ?? {}) as Record<string, unknown>;
    const mandatory = Array.isArray(stack.mandatory) ? stack.mandatory : [];
    const first = mandatory[0] as Record<string, unknown> | undefined;
    const topDeficiency =
        (first?.indication as string) ||
        (first?.name as string) ||
        'nutrient deficiency';

    const pr = (ipd?.pricing ?? {}) as Record<string, unknown>;
    const priceInr = typeof pr.finalMRP === 'number' ? pr.finalMRP : null;

    return { bodyScore, topDeficiency, priceInr };
}

/** Fires every time a user's health report is (re)generated — unlike other phase3 sends, this is not a one-time event. */
export async function sendUserReportGenerated(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) { log('no_conv', { userId }); return; }

        const token = await generateMagicLink(ctx.waPhoneNumber, ctx.conversationId);

        await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: USER_REPORT_GENERATED_TEMPLATE_NAME,
            components: [
                { type: 'body', parameters: [{ type: 'text', text: ctx.name }] },
                {
                    type: 'button',
                    sub_type: 'url',
                    index: '0',
                    parameters: [{ type: 'text', text: `${token}?to=dashboard` }],
                },
            ],
        });
        await recordAutomationEvent(ctx.conversationId, 'user_report_generated');
        log('sent', { event: 'user_report_generated', userId });
    } catch (err) {
        logAppError('whatsapp.phase3.user_report_generated', err, { userId });
    }
}

/** Records the moment an IPD is released to the user (admin "Release to User") — anchors the 6h payment-reminder tick. */
export async function markIpdReleasedToUser(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) { log('no_conv', { userId }); return; }
        await recordAutomationEvent(ctx.conversationId, 'ipd_released_to_user');
    } catch (err) {
        logAppError('whatsapp.phase3.mark_released_to_user', err, { userId });
    }
}

/** 6h-unpaid reminder — fired by runPhase3Tick, once per conversation. */
export async function sendPaymentReminder(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) { log('no_conv', { userId }); return; }
        if (await hasAutomationEventFired(ctx.conversationId, 'payment_template_sent')) return;

        const token = await generateMagicLink(ctx.waPhoneNumber, ctx.conversationId);

        await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: PAYMENT_TEMPLATE_NAME,
            components: [
                { type: 'body', parameters: [{ type: 'text', text: ctx.name }] },
                {
                    type: 'button',
                    sub_type: 'url',
                    index: '0',
                    parameters: [{ type: 'text', text: `${token}?to=dashboard` }],
                },
            ],
        });
        await recordAutomationEvent(ctx.conversationId, 'payment_template_sent');
        log('sent', { event: 'payment_template', userId });
    } catch (err) {
        logAppError('whatsapp.phase3.payment_reminder', err, { userId });
    }
}

/** 6h-after-payment_template follow-up — fired by runPhase3Tick, once per conversation, only if still unpaid. */
export async function sendPaymentFollowUpReminder(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) { log('no_conv', { userId }); return; }
        if (await hasAutomationEventFired(ctx.conversationId, 'payment_template_follow_up_sent')) return;

        const token = await generateMagicLink(ctx.waPhoneNumber, ctx.conversationId);

        await sendWhatsAppTemplateMessage(ctx.waPhoneNumber, {
            templateName: PAYMENT_TEMPLATE_FOLLOW_UP_NAME,
            components: [
                { type: 'body', parameters: [{ type: 'text', text: ctx.name }] },
                {
                    type: 'button',
                    sub_type: 'url',
                    index: '0',
                    parameters: [{ type: 'text', text: `${token}?to=dashboard` }],
                },
            ],
        });
        await recordAutomationEvent(ctx.conversationId, 'payment_template_follow_up_sent');
        log('sent', { event: 'payment_template_follow_up', userId });
    } catch (err) {
        logAppError('whatsapp.phase3.payment_followup_reminder', err, { userId });
    }
}

export async function sendPhase3PlanReady(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) { log('no_conv', { userId }); return; }
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_plan_ready_sent')) return;

        const { bodyScore, topDeficiency } = await getIpdSummary(userId);

        await sendWhatsAppTextMessage(
            ctx.waPhoneNumber,
            `📊 ${ctx.name}, your plan is ready.\n\n` +
            `Body Score: ${bodyScore || '—'}/100\n` +
            `🎯 Top priority: ${topDeficiency}\n\n` +
            `Open your full report here 👉 ${REPORT_LINK}\n\n` +
            `Take your time reading it. We'll check in shortly if you have any questions. 💚`
        );

        await prisma.whatsAppConversation.update({
            where: { id: ctx.conversationId },
            data: { phase: 3, phaseEnteredAt: new Date() },
        });

        await recordAutomationEvent(ctx.conversationId, 'phase3_plan_ready_sent');
        log('sent', { event: 'plan_ready', userId, bodyScore, topDeficiency });
    } catch (err) {
        logAppError('whatsapp.phase3.plan_ready', err, { userId });
    }
}

export async function sendPhase3PlanFollowUp(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_plan_followup_sent')) return;

        await sendWhatsAppTextMessage(
            ctx.waPhoneNumber,
            `💬 What questions do you have about your plan? Happy to help — just reply here.`
        );
        await recordAutomationEvent(ctx.conversationId, 'phase3_plan_followup_sent');
        log('sent', { event: 'plan_followup', userId });
    } catch (err) {
        logAppError('whatsapp.phase3.plan_followup', err, { userId });
    }
}

export async function sendPhase3PaymentLink(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_payment_link_sent')) return;

        const { priceInr } = await getIpdSummary(userId);
        const amountStr = priceInr ? `Rs ${priceInr.toLocaleString('en-IN')}` : 'your plan amount';

        await sendWhatsAppTextMessage(
            ctx.waPhoneNumber,
            `💳 To activate your plan: 👉 ${REPORT_LINK}\n\n` +
            `Amount: ${amountStr}`
        );
        await recordAutomationEvent(ctx.conversationId, 'phase3_payment_link_sent');
        log('sent', { event: 'payment_link', userId, priceInr });
    } catch (err) {
        logAppError('whatsapp.phase3.payment_link', err, { userId });
    }
}

export async function sendPhase3DoctorDelayed(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_doctor_delayed_sent')) return;

        await sendWhatsAppTextMessage(
            ctx.waPhoneNumber,
            `Your plan is still under clinical review — our doctor is being thorough. Expected within a few hours. 👨‍⚕️`
        );
        await recordAutomationEvent(ctx.conversationId, 'phase3_doctor_delayed_sent');
        log('sent', { event: 'doctor_delayed', userId });
    } catch (err) {
        logAppError('whatsapp.phase3.doctor_delayed', err, { userId });
    }
}

export async function sendPhase3PlanExpiring(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_plan_expiry_day5_sent')) return;

        const { bodyScore, topDeficiency, priceInr } = await getIpdSummary(userId);
        const amountStr = priceInr ? `Rs ${priceInr.toLocaleString('en-IN')}` : 'your plan amount';

        await sendWhatsAppTextMessage(
            ctx.waPhoneNumber,
            `${ctx.name}, your personalised plan is ready and waiting. 📊\n\n` +
            `Body Score ${bodyScore || '—'}/100 — your plan addresses ${topDeficiency} directly.\n\n` +
            `👉 Activate here: ${REPORT_LINK}\n` +
            `Amount: ${amountStr}`
        );
        await recordAutomationEvent(ctx.conversationId, 'phase3_plan_expiry_day5_sent');
        log('sent', { event: 'plan_expiry_day5', userId });
    } catch (err) {
        logAppError('whatsapp.phase3.plan_expiry_day5', err, { userId });
    }
}

export async function sendPhase3PlanExpired(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_plan_expiry_day7_sent')) return;

        await sendWhatsAppTextMessage(
            ctx.waPhoneNumber,
            `Your plan window has closed for now — but your results are saved.\n\n` +
            `👉 ${REPORT_LINK} to pick up where you left off.`
        );
        await recordAutomationEvent(ctx.conversationId, 'phase3_plan_expiry_day7_sent');
        log('sent', { event: 'plan_expiry_day7', userId });
    } catch (err) {
        logAppError('whatsapp.phase3.plan_expiry_day7', err, { userId });
    }
}

export async function sendPhase3TypeCEscalation(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_type_c_escalation_sent')) return;

        await sendWhatsAppTextMessage(
            ctx.waPhoneNumber,
            `🩸 Your results are in.\n\n` +
            `👨‍⚕️ Our doctor is reviewing them personally — a few markers need careful attention before we build your plan.\n\n` +
            `You'll hear from our clinical team directly within 24 hours.`
        );
        await recordAutomationEvent(ctx.conversationId, 'phase3_type_c_escalation_sent');
        log('sent', { event: 'type_c_escalation', userId });
    } catch (err) {
        logAppError('whatsapp.phase3.type_c_escalation', err, { userId });
    }
}

export async function sendPhase3PaymentConfirmed(userId: string) {
    try {
        const ctx = await resolveConv(userId);
        if (!ctx) return;
        if (await hasAutomationEventFired(ctx.conversationId, 'phase3_payment_confirmed_sent')) return;

        await sendWhatsAppTextMessage(
            ctx.waPhoneNumber,
            `✅ Payment confirmed. Your plan is now active.\n\n` +
            `📦 We're starting to pack your 30-day kit now.\n` +
            `You'll get a dispatch notification with tracking in about 3 days.\n\n` +
            `📋 Your supplement plan and daily protocol are in your report — worth reading so you know exactly what's coming.\n\n` +
            `🚚 Expected delivery: 5-9 days. We'll keep you updated here.`
        );

        await prisma.whatsAppConversation.update({
            where: { id: ctx.conversationId },
            data: { phase: 4, phaseEnteredAt: new Date() },
        });

        await recordAutomationEvent(ctx.conversationId, 'phase3_payment_confirmed_sent');
        log('sent', { event: 'payment_confirmed', userId, phaseNow: 4 });
    } catch (err) {
        logAppError('whatsapp.phase3.payment_confirmed', err, { userId });
    }
}

import { sendWhatsAppTemplateMessage, sendWhatsAppTextMessage, sendWhatsAppCtaUrlMessage } from '@/lib/whatsapp/sendWhatsapp';
import { recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { generateMagicLink } from '@/lib/whatsapp/journey/magicLink';
import {
    buildSmartCtaButtonComponents,
    buildScheduleBloodTestButtonComponent,
    buildStartQuestionnaireButtonComponent,
} from '@/lib/whatsapp/journey/funnelDestination';

/**
 * Phase 1 (lead -> questionnaire) Meta templates, per UVERAA_AUTOMATED_JOURNEY_SPEC_V8 Part 2.
 * Template names/media/IDs are "exact, as approved" per the spec — names must match what's
 * registered in Meta Business Manager exactly, or the send will be rejected by the Graph API.
 */
const TEMPLATES = {
    T2: {
        name: 'sequence_message1_questionnaire1',
        mediaUrl:
            'https://uveraa-bucket.s3.ap-south-1.amazonaws.com/media/4da6ee83-69ae-4823-a6bd-f2a297ae32b0-Gemini_Generated_Image_suncx8suncx8sunc.png',
    },
    // Meta template ID: 1410351721113016
    T3: { name: 'sequence_message2_bloodwork2' },
    RA: {
        name: 'sequence_message3_noreply',
        mediaUrl:
            'https://uveraa-bucket.s3.ap-south-1.amazonaws.com/media/b3746469-c110-4dcd-be8f-495e463c315c-WhatsApp_Image_2026-06-15_at_7.36.29_PM.jpeg',
    },
    RB: { name: 'sequence_message3_pending_questionnaire' },
    RC: { name: 'sequence_message3_pending_bloodwork' },
} as const;

// Meta template ID: 1702370937462035
const QUESTIONNAIRE_BLOOD_TEST1_TEMPLATE_NAME = 'questionnaire_blood_test1';

const T2_BODY = `Here's what founding cohort members get:

🩸 Blood work — ₹1,000 (powered by Thyrocare, NABL certified)
🎁 100% redeemable when you start your plan
💊 10% discount on supplement subscription
👩‍⚕️ Dietitian + clinical team
📦 Curated Uveraa welcome kit
Offer Valid till June 2026 only*

30-Day Supplement package, personalised to your blood work, delivered to your doorstep

Step 1: A 5-minute questionnaire to help us understand your body better. Then you upload or schedule for blood work.`;

/**
 * DISABLED — deliberately not wired to any trigger. T2 only ever fired 24h after T1, or when
 * T1's "Know more" CTA was tapped, and T1 (welcome_message_cohort_jun2026) has been removed.
 * Kept so the approved copy/media isn't lost; do not re-attach without a product decision.
 */
export async function sendT2(conversationId: string, waPhoneNumber: string, _name: string) {
    const token = await generateMagicLink(waPhoneNumber, conversationId);
    console.log(`[whatsapp:t2_magic_link] conversationId=${conversationId} token=${token}`);

    const result = await sendWhatsAppCtaUrlMessage(waPhoneNumber, {
        imageUrl: TEMPLATES.T2.mediaUrl,
        bodyText: T2_BODY,
        ctaText: 'Start Questionnaire',
        ctaUrl: `${(process.env.NEXTAUTH_URL ?? 'https://uveraa.com').replace(/\/$/, '')}/api/auth/whatsapp-link/${token}`,
    });
    if (!result.success) return;
    await recordAutomationEvent(conversationId, 't2_sent');
}

/**
 * DISABLED — sequence_message2_bloodwork2 is no longer sent. Its "Schedule Blood Test" call to
 * action sends people to book blood work after the questionnaire, and in the package flow they
 * have paid and booked before they ever reach the second half. Callers still record the
 * questionnaire as submitted; they just no longer message about it. Kept, rather than deleted, so
 * the approved template wiring is not lost; do not re-attach without a product decision.
 */
export async function sendT3(_conversationId: string, _waPhoneNumber: string, _name: string): Promise<void> {
    return;
}

/** The original T3 send, preserved while sendT3 is disabled. Not called anywhere. */
export async function sendT3Legacy(conversationId: string, waPhoneNumber: string, name: string) {
    // "Schedule Blood Test" is a dynamic URL button (magic link, smart_schedule waterfall);
    // "Know Test" stays a static QUICK_REPLY — no component needed for it.
    const token = await generateMagicLink(waPhoneNumber, conversationId);
    const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
        templateName: TEMPLATES.T3.name,
        components: [
            { type: 'body', parameters: [{ type: 'text', text: name || 'there' }] },
            ...buildScheduleBloodTestButtonComponent(token),
        ],
    });
    if (!result.success) return;
    await recordAutomationEvent(conversationId, 't3_sent');
}

/**
 * DISABLED — deliberately not wired to any trigger. R-A was the Day-4 "no reply to T1" nudge,
 * so it has no meaning now that T1 (welcome_message_cohort_jun2026) has been removed.
 * Kept so the approved copy/media isn't lost; do not re-attach without a product decision.
 */
export async function sendRA(conversationId: string, waPhoneNumber: string, name: string) {
    // Header (image) is static in the approved template — only pass body params.
    const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
        templateName: TEMPLATES.RA.name,
        components: [{ type: 'body', parameters: [{ type: 'text', text: name || 'there' }] }],
    });
    if (!result.success) return;
    await recordAutomationEvent(conversationId, 'ra_sent');
}

export async function sendRB(conversationId: string, waPhoneNumber: string, name: string) {
    // "Get me started" is a dynamic URL button (magic link, smart waterfall) — logs the
    // recipient in and resumes wherever they left off: questionnaire if unfinished, else
    // blood-test / dashboard / funnel page. Header (image) is static in the approved
    // template — only pass body + button params.
    const token = await generateMagicLink(waPhoneNumber, conversationId);
    const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
        templateName: TEMPLATES.RB.name,
        components: [
            { type: 'body', parameters: [{ type: 'text', text: name || 'there' }] },
            ...buildStartQuestionnaireButtonComponent(token),
        ],
    });
    if (!result.success) return;
    await recordAutomationEvent(conversationId, 'rb_sent');
}

export async function sendRC(conversationId: string, waPhoneNumber: string, name: string) {
    // "Book the Blood Work" is a dynamic URL button (magic link, smart_schedule waterfall);
    // "Want to Know More" stays a static QUICK_REPLY — no component needed for it.
    const token = await generateMagicLink(waPhoneNumber, conversationId);
    const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
        templateName: TEMPLATES.RC.name,
        components: [
            { type: 'body', parameters: [{ type: 'text', text: name || 'there' }] },
            ...buildScheduleBloodTestButtonComponent(token),
        ],
    });
    if (!result.success) return;
    await recordAutomationEvent(conversationId, 'rc_sent');
}

/**
 * 4h nudge after a founders_video/founders_image_new campaign send — fires only if the user
 * still hasn't started the questionnaire or uploaded/scheduled a blood test. Both buttons
 * ("Start Questionnaire", "Schedule Your Blood Test") are dynamic URL buttons carrying the
 * same magic-link token with `?to=smart` — the whatsapp-link redirect resolves whichever
 * step the recipient is actually on (see lib/whatsapp/journey/funnelDestination.ts),
 * regardless of which button they tap.
 */
export async function sendQuestionnaireBloodTest1Nudge(conversationId: string, waPhoneNumber: string) {
    const token = await generateMagicLink(waPhoneNumber, conversationId);
    const result = await sendWhatsAppTemplateMessage(waPhoneNumber, {
        templateName: QUESTIONNAIRE_BLOOD_TEST1_TEMPLATE_NAME,
        components: buildSmartCtaButtonComponents(token),
    });
    if (!result.success) return;
    await recordAutomationEvent(conversationId, 'questionnaire_blood_test1_sent');
}

/** R-C's second CTA fires the FAQ-2 ("how does it work") reply automatically on tap. */
export async function sendFaqReplyText(waPhoneNumber: string, replyText: string) {
    await sendWhatsAppTextMessage(waPhoneNumber, replyText);
}

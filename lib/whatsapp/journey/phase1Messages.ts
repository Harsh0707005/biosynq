import { sendWhatsAppTemplateMessage, sendWhatsAppTextMessage, sendWhatsAppCtaUrlMessage, sendWhatsAppReplyButtons } from '@/lib/whatsapp/sendWhatsapp';
import { recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { generateMagicLink } from '@/lib/whatsapp/journey/magicLink';

/**
 * Phase 1 (lead -> questionnaire) Meta templates, per UVERAA_AUTOMATED_JOURNEY_SPEC_V8 Part 2.
 * Template names/media/IDs are "exact, as approved" per the spec — names must match what's
 * registered in Meta Business Manager exactly, or the send will be rejected by the Graph API.
 */
const TEMPLATES = {
    T1: {
        name: 'welcome_message_cohort_jun2026',
        mediaUrl: 'https://uveraa-bucket.s3.ap-south-1.amazonaws.com/media/uvera(v1)_final-2.mp4',
    },
    T2: {
        name: 'sequence_message1_questionnaire1',
        mediaUrl:
            'https://uveraa-bucket.s3.ap-south-1.amazonaws.com/media/4da6ee83-69ae-4823-a6bd-f2a297ae32b0-Gemini_Generated_Image_suncx8suncx8sunc.png',
    },
    T3: { name: 'sequence_message2_bloodwork1' },
    RA: {
        name: 'sequence_message3_noreply',
        mediaUrl:
            'https://uveraa-bucket.s3.ap-south-1.amazonaws.com/media/b3746469-c110-4dcd-be8f-495e463c315c-WhatsApp_Image_2026-06-15_at_7.36.29_PM.jpeg',
    },
    RB: { name: 'sequence_message3_pending_questionnaire' },
    RC: { name: 'sequence_message3_pending_bloodwork' },
} as const;

export async function sendT1(conversationId: string, waPhoneNumber: string, name: string) {
    // Header (video) is static in the approved template — Meta uses it automatically.
    // Only pass body params for variable fields.
    await sendWhatsAppTemplateMessage(waPhoneNumber, {
        templateName: TEMPLATES.T1.name,
        components: [{ type: 'body', parameters: [{ type: 'text', text: name }] }],
    });
    await recordAutomationEvent(conversationId, 't1_sent');
}

const T2_BODY = `Here's what founding cohort members get:

🩸 Blood work — ₹1,000 (powered by Thyrocare, NABL certified)
🎁 100% redeemable when you start your plan
💊 10% discount on supplement subscription
👩‍⚕️ Dietitian + clinical team
📦 Curated Uveraa welcome kit
Offer Valid till June 2026 only*

30-Day Supplement package, personalised to your blood work, delivered to your doorstep

Step 1: A 5-minute questionnaire to help us understand your body better. Then you upload or schedule for blood work.`;

export async function sendT2(conversationId: string, waPhoneNumber: string, _name: string) {
    const token = await generateMagicLink(waPhoneNumber, conversationId);
    console.log(`[whatsapp:t2_magic_link] conversationId=${conversationId} token=${token}`);

    await sendWhatsAppCtaUrlMessage(waPhoneNumber, {
        imageUrl: TEMPLATES.T2.mediaUrl,
        bodyText: T2_BODY,
        ctaText: 'Start My Questionnaire',
        ctaUrl: `${(process.env.NEXTAUTH_URL ?? 'https://uveraa.com').replace(/\/$/, '')}/api/auth/whatsapp-link/${token}`,
    });
    await recordAutomationEvent(conversationId, 't2_sent');
}

const T3_BODY = (name: string) =>
    `Thanks for completing your profile, ${name}\n\nLast step: Book your blood work.\n\n🩸 40+ biomarkers · Powered by Thyrocare\n💳 ₹1,000 on sample collection — 100% redeemed when you subscribe for supplement package\n🏠 At-home sample collection · 24-hour scheduling\n\nOnce results are in (7-8 hours), we'll build your personalised supplement kit.`;

export async function sendT3(conversationId: string, waPhoneNumber: string, name: string) {
    await sendWhatsAppReplyButtons(waPhoneNumber, T3_BODY(name), [
        { id: 'schedule_blood_test', title: 'Schedule Blood Test' },
    ]);
    await recordAutomationEvent(conversationId, 't3_sent');
}

export async function sendRA(conversationId: string, waPhoneNumber: string, name: string) {
    // Header (image) is static in the approved template — only pass body params.
    await sendWhatsAppTemplateMessage(waPhoneNumber, {
        templateName: TEMPLATES.RA.name,
        components: [{ type: 'body', parameters: [{ type: 'text', text: name }] }],
    });
    await recordAutomationEvent(conversationId, 'ra_sent');
}

export async function sendRB(conversationId: string, waPhoneNumber: string, name: string) {
    await sendWhatsAppTemplateMessage(waPhoneNumber, {
        templateName: TEMPLATES.RB.name,
        components: [{ type: 'body', parameters: [{ type: 'text', text: name }] }],
    });
    await recordAutomationEvent(conversationId, 'rb_sent');
}

export async function sendRC(conversationId: string, waPhoneNumber: string, name: string) {
    await sendWhatsAppTemplateMessage(waPhoneNumber, {
        templateName: TEMPLATES.RC.name,
        components: [{ type: 'body', parameters: [{ type: 'text', text: name }] }],
    });
    await recordAutomationEvent(conversationId, 'rc_sent');
}

/** R-C's second CTA fires the FAQ-2 ("how does it work") reply automatically on tap. */
export async function sendFaqReplyText(waPhoneNumber: string, replyText: string) {
    await sendWhatsAppTextMessage(waPhoneNumber, replyText);
}

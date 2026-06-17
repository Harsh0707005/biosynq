import { sendWhatsAppTemplateMessage, sendWhatsAppTextMessage, sendWhatsAppCtaUrlMessage } from '@/lib/whatsapp/sendWhatsapp';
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

export async function sendT2(conversationId: string, waPhoneNumber: string, _name: string) {
    // T2 template has a variable image header but a static URL button (no dynamic {{1}} in button URL).
    // Send the template first, then follow up with a personal magic-link as plain text.
    await sendWhatsAppTemplateMessage(waPhoneNumber, {
        templateName: TEMPLATES.T2.name,
        components: [
            { type: 'header', parameters: [{ type: 'image', image: { link: TEMPLATES.T2.mediaUrl } }] },
        ],
    });

    const token = await generateMagicLink(waPhoneNumber, conversationId);
    console.log(`[whatsapp:t2_magic_link] conversationId=${conversationId} token=${token}`);
    const magicUrl = `https://uveraa.com/api/auth/whatsapp-link/${token}`;
    await sendWhatsAppTextMessage(waPhoneNumber, `👉 Your personal link to start (valid 48h):\n${magicUrl}`);

    await recordAutomationEvent(conversationId, 't2_sent');
}

export async function sendT3(conversationId: string, waPhoneNumber: string, name: string) {
    await sendWhatsAppTemplateMessage(waPhoneNumber, {
        templateName: TEMPLATES.T3.name,
        components: [{ type: 'body', parameters: [{ type: 'text', text: name }] }],
    });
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

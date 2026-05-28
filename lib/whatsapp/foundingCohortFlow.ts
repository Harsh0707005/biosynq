import { logAppError } from '@/lib/logging/appErrorLog';
import { prisma } from '@/lib/prisma/db';
import {
    sendWhatsAppReplyButtons,
    sendWhatsAppTemplateMessage,
    sendWhatsAppTextMessage,
} from '@/lib/whatsapp/sendWhatsapp';

/** Meta HSM id (reference only); Cloud API sends by template name. */
export const FOUNDING_WELCOME_TEMPLATE_META_ID = '998511869363173';

export const FOUNDING_WELCOME_TEMPLATE_NAME =
    process.env.WHATSAPP_FOUNDING_WELCOME_TEMPLATE_NAME || 'welcome_3_080526';

/** First language tried; we fall back to others if Meta rejects (wrong locale is very common). */
export const FOUNDING_WELCOME_TEMPLATE_LANG =
    process.env.WHATSAPP_FOUNDING_WELCOME_TEMPLATE_LANG || 'en_US';

function welcomeTemplateLanguageCandidates(): string[] {
    const env = process.env.WHATSAPP_FOUNDING_WELCOME_TEMPLATE_LANG?.trim();
    const fallbacks = ['en_US', 'en', 'hi_IN', 'hi'];
    const ordered = env ? [env, ...fallbacks] : fallbacks;
    return [...new Set(ordered)];
}

const BENEFITS_BODY = `As a founding member, you get all of this:
1. 10% discount for three months on your supplement purchase
2. Redeemable blood work costs
3. Uveraa welcome kit
4. Meaningful say in building Uveraa.`;

const RESERVED_BODY = 'Your spot in the Uveraa founding cohort is reserved.';

const FOUNDING_STEP = {
    welcomeSent: 'welcome_sent',
    benefitsShown: 'benefits_shown',
    waitlistDone: 'waitlist_done',
} as const;

const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

const matchesBenefitsIntent = (text: string, replyId?: string) => {
    if (replyId === 'founding:confirm_spot') return false;
    if (replyId === 'founding:view_benefits') return true;
    if (replyId) {
        const payload = normalize(replyId);
        if (payload.includes('benefit') || payload.includes('know my benefits')) return true;
    }
    const n = normalize(text);
    return /\bbenefits\b/.test(n) || /\bbenefit\b/.test(n) || n.includes('know my benefits');
};

const matchesConfirmIntent = (text: string, replyId?: string) => {
    if (replyId === 'founding:confirm_spot') return true;
    const n = normalize(text);
    if (n.includes('confirm my spot')) return true;
    if (n.includes('reserve my spot')) return true;
    if (n.includes('confirm spot')) return true;
    if (n === 'reserve' || /\breserve\b/.test(n)) return true;
    if (n === 'confirm' || /\bconfirm\b/.test(n)) return true;
    return false;
};

async function sendBenefitsWithConfirmCta(to: string) {
    await sendWhatsAppReplyButtons(to, BENEFITS_BODY, [{ id: 'founding:confirm_spot', title: 'Confirm my spot' }]);
}

async function sendConfirmReservationPrompt(to: string) {
    await sendWhatsAppReplyButtons(
        to,
        'To reserve your founding-member spot, tap below or reply "confirm" / "reserve".',
        [{ id: 'founding:confirm_spot', title: 'Confirm my spot' }],
    );
}

async function sendFoundingWelcomeTemplate(waPhoneNumber: string): Promise<boolean> {
    let lastError: unknown;
    for (const languageCode of welcomeTemplateLanguageCandidates()) {
        const sendRes = await sendWhatsAppTemplateMessage(waPhoneNumber, {
            templateName: FOUNDING_WELCOME_TEMPLATE_NAME,
            languageCode,
        });
        if (sendRes.success) {
            return true;
        }
        lastError = sendRes.error;
        console.error('[Founding welcome] Template send failed', {
            templateName: FOUNDING_WELCOME_TEMPLATE_NAME,
            languageCode,
            error: sendRes.error,
        });
        logAppError('whatsapp.founding_welcome_template', new Error('Template send failed'), {
            templateName: FOUNDING_WELCOME_TEMPLATE_NAME,
            languageCode,
            metaResponse: sendRes.error,
        });
    }

    console.error('[Founding welcome] Exhausted language candidates', {
        templateName: FOUNDING_WELCOME_TEMPLATE_NAME,
        lastError,
    });
    logAppError('whatsapp.founding_welcome_exhausted', new Error('All template language attempts failed'), {
        templateName: FOUNDING_WELCOME_TEMPLATE_NAME,
        lastError,
    });
    await sendWhatsAppTextMessage(
        waPhoneNumber,
        'We could not send the welcome template from Meta. Please try again shortly. If this keeps happening, the template language in Meta must match the app (often en_US) — your team can set WHATSAPP_FOUNDING_WELCOME_TEMPLATE_LANG.'
    );
    return false;
}

async function hasWelcomeTemplateAlreadyBeenSent(conversationId: string): Promise<boolean> {
    const existing = await prisma.whatsAppMessage.findFirst({
        where: {
            conversationId,
            direction: 'OUTBOUND',
            templateName: FOUNDING_WELCOME_TEMPLATE_NAME,
        },
        select: { id: true },
    });
    return Boolean(existing?.id);
}

async function completeFoundingReservation(conversationId: string, waPhoneNumber: string) {
    const existing = await prisma.waitlistUser.findUnique({
        where: { phoneNumber: waPhoneNumber },
        select: { name: true },
    });
    const name = existing?.name?.trim() || 'Founding Member';

    await prisma.$transaction([
        prisma.waitlistUser.upsert({
            where: { phoneNumber: waPhoneNumber },
            create: {
                phoneNumber: waPhoneNumber,
                name,
                resonance: [],
                foundingCohortReservedAt: new Date(),
            },
            update: {
                foundingCohortReservedAt: new Date(),
            },
        }),
        prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: {
                foundingFlowStep: FOUNDING_STEP.waitlistDone,
                foundingDraftName: null,
                foundingDraftGender: null,
                foundingDraftAge: null,
            },
        }),
    ]);
    await sendWhatsAppTextMessage(waPhoneNumber, RESERVED_BODY);
}

export async function tryHandleFoundingCohortFlow(input: {
    conversationId: string;
    waPhoneNumber: string;
    incomingText: string;
    interactiveReplyId?: string;
    interactiveReplyTitle?: string;
}): Promise<boolean> {
    const { conversationId, waPhoneNumber } = input;
    const replyId = input.interactiveReplyId;
    const text = input.incomingText.trim() || input.interactiveReplyTitle?.trim() || '';

    const [waitlistRow, conv] = await Promise.all([
        prisma.waitlistUser.findUnique({
            where: { phoneNumber: waPhoneNumber },
            select: { foundingCohortReservedAt: true, name: true },
        }),
        prisma.whatsAppConversation.findUnique({
            where: { id: conversationId },
            select: {
                foundingWelcomeSentAt: true,
                foundingFlowStep: true,
            },
        }),
    ]);

    if (!conv) return false;

    const foundingEnrolled = Boolean(waitlistRow?.foundingCohortReservedAt);

    if (foundingEnrolled) {
        if (matchesBenefitsIntent(text, replyId)) {
            await sendWhatsAppTextMessage(waPhoneNumber, BENEFITS_BODY);
            return true;
        }
        await sendWhatsAppReplyButtons(
            waPhoneNumber,
            "You're already registered for the Uveraa founding cohort.",
            [{ id: 'founding:view_benefits', title: 'View Benefits' }]
        );
        return true;
    }

    /** First contact: send founder welcome template once per conversation. */
    const alreadySentTemplate = await hasWelcomeTemplateAlreadyBeenSent(conversationId);
    if (!conv.foundingWelcomeSentAt && !alreadySentTemplate) {
        const claimed = await prisma.whatsAppConversation.updateMany({
            where: { id: conversationId, foundingWelcomeSentAt: null },
            data: {
                foundingWelcomeSentAt: new Date(),
                foundingFlowStep: FOUNDING_STEP.welcomeSent,
            },
        });

        if (claimed.count > 0) {
            const sent = await sendFoundingWelcomeTemplate(waPhoneNumber);
            if (!sent) {
                await prisma.whatsAppConversation.update({
                    where: { id: conversationId },
                    data: { foundingWelcomeSentAt: null, foundingFlowStep: null },
                });
            }
            return true;
        }
    }

    // Backfill legacy rows where template was sent but marker was not persisted.
    if (!conv.foundingWelcomeSentAt && alreadySentTemplate) {
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: {
                foundingWelcomeSentAt: new Date(),
                foundingFlowStep: conv.foundingFlowStep ?? FOUNDING_STEP.welcomeSent,
            },
        });
    }

    const activeStep = conv.foundingFlowStep || FOUNDING_STEP.welcomeSent;

    if (activeStep === FOUNDING_STEP.welcomeSent) {
        if (matchesBenefitsIntent(text, replyId)) {
            await sendBenefitsWithConfirmCta(waPhoneNumber);
            await prisma.whatsAppConversation.update({
                where: { id: conversationId },
                data: { foundingFlowStep: FOUNDING_STEP.benefitsShown },
            });
            return true;
        }
        if (matchesConfirmIntent(text, replyId)) {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                'Have you already read the founding member benefits? Reply "benefits" to see them, or say "confirm" again after you have read them if you want to reserve your spot.'
            );
            return true;
        }
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            `Thanks for reaching out. Reply "benefits" to see founding member perks, or "confirm" / "reserve" when you are ready to hold your spot.`
        );
        return true;
    }

    if (activeStep === FOUNDING_STEP.benefitsShown) {
        if (matchesConfirmIntent(text, replyId)) {
            await completeFoundingReservation(conversationId, waPhoneNumber);
            return true;
        }
        if (matchesBenefitsIntent(text, replyId)) {
            await sendBenefitsWithConfirmCta(waPhoneNumber);
            return true;
        }
        await sendConfirmReservationPrompt(waPhoneNumber);
        return true;
    }

    /** Legacy rows from older name/gender/age steps. */
    if (activeStep === 'awaiting_name' || activeStep === 'awaiting_gender' || activeStep === 'awaiting_age') {
        if (matchesBenefitsIntent(text, replyId)) {
            await sendBenefitsWithConfirmCta(waPhoneNumber);
            await prisma.whatsAppConversation.update({
                where: { id: conversationId },
                data: { foundingFlowStep: FOUNDING_STEP.benefitsShown },
            });
            return true;
        }
        if (matchesConfirmIntent(text, replyId)) {
            await completeFoundingReservation(conversationId, waPhoneNumber);
            return true;
        }
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            'Reply "benefits" to see founding member perks, or "confirm" / "reserve" to hold your spot.'
        );
        return true;
    }

    await sendWhatsAppTextMessage(
        waPhoneNumber,
        'Reply "benefits" to see founding member perks, or "confirm" / "reserve" to hold your spot.'
    );
    return true;
}

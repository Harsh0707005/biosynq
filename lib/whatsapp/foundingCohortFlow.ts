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
    // Match typical Meta locales; template must exist for at least one of these in Business Manager.
    const fallbacks = ['en_US', 'en', 'hi_IN', 'hi'];
    const ordered = env ? [env, ...fallbacks] : fallbacks;
    return [...new Set(ordered)];
}

const BENEFITS_BODY = `As a founding member, you get all of this:
1. 10% discount for three months on your supplement purchase
2. Redeemable blood work costs against the first month supplements plan (₹1200)
3. Uveraa welcome kit
4. Meaningful say in building Uveraa.`;

const RESERVED_BODY = 'Your spot in the Uveraa founding cohort is reserved.';

const FOUNDING_STEP = {
    welcomeSent: 'welcome_sent',
    benefitsShown: 'benefits_shown',
    awaitingName: 'awaiting_name',
    awaitingGender: 'awaiting_gender',
    awaitingAge: 'awaiting_age',
    waitlistDone: 'waitlist_done',
} as const;

type FoundingStep = (typeof FOUNDING_STEP)[keyof typeof FOUNDING_STEP];

const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

const matchesBenefitsIntent = (text: string, replyId?: string) => {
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
    if (/\breserve\b/.test(n)) return true;
    if (/\bconfirm\b/.test(n)) return true;
    return false;
};

const isValidWaitlistName = (name: string): boolean => {
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 60) return false;
    return /^[a-zA-Z][a-zA-Z\s.'-]*$/.test(trimmed);
};

const parseGenderFromInteractive = (replyId?: string): string | null => {
    if (replyId === 'founding:gender_male') return 'Male';
    if (replyId === 'founding:gender_female') return 'Female';
    if (replyId === 'founding:gender_other') return 'Other';
    return null;
};

const parseGenderFromText = (text: string): string | null => {
    const n = normalize(text);
    if (n === 'm' || n === 'male' || n === 'man') return 'Male';
    if (n === 'f' || n === 'female' || n === 'woman') return 'Female';
    if (n === 'other' || n.includes('prefer not')) return 'Other';
    return null;
};

const parseAge = (text: string): number | null => {
    const m = text.match(/\b(\d{1,3})\b/);
    if (!m) return null;
    const v = Number(m[1]);
    if (Number.isNaN(v) || v < 13 || v > 120) return null;
    return v;
};

async function sendBenefitsWithConfirmCta(to: string) {
    await sendWhatsAppReplyButtons(to, BENEFITS_BODY, [{ id: 'founding:confirm_spot', title: 'Confirm my spot' }]);
}

async function sendGenderQuestion(to: string) {
    await sendWhatsAppReplyButtons(to, 'What is your gender?', [
        { id: 'founding:gender_male', title: 'Male' },
        { id: 'founding:gender_female', title: 'Female' },
        { id: 'founding:gender_other', title: 'Other' },
    ]);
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
            select: { foundingCohortReservedAt: true },
        }),
        prisma.whatsAppConversation.findUnique({
            where: { id: conversationId },
            select: {
                foundingWelcomeSentAt: true,
                foundingFlowStep: true,
                foundingDraftName: true,
                foundingDraftGender: true,
                foundingDraftAge: true,
            },
        }),
    ]);

    if (!conv) return false;

    const foundingEnrolled = Boolean(waitlistRow?.foundingCohortReservedAt);

    /** Completed cohort signup — only this branch + benefits replay (no confirm CTA). */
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

    /** First contact: send welcome once; honor Benefits/confirm taps instead of replaying welcome. */
    if (!conv.foundingWelcomeSentAt) {
        if (matchesBenefitsIntent(text, replyId)) {
            await sendBenefitsWithConfirmCta(waPhoneNumber);
            await prisma.whatsAppConversation.update({
                where: { id: conversationId },
                data: {
                    foundingWelcomeSentAt: new Date(),
                    foundingFlowStep: FOUNDING_STEP.benefitsShown,
                },
            });
            return true;
        }

        if (matchesConfirmIntent(text, replyId)) {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                'Have you already read the founding member benefits? Reply "benefits" to see them, or say "confirm" again after you have read them if you want to reserve your spot.'
            );
            await prisma.whatsAppConversation.update({
                where: { id: conversationId },
                data: {
                    foundingWelcomeSentAt: new Date(),
                    foundingFlowStep: FOUNDING_STEP.welcomeSent,
                },
            });
            return true;
        }

        let sendOk = false;
        let lastError: unknown;
        for (const languageCode of welcomeTemplateLanguageCandidates()) {
            const sendRes = await sendWhatsAppTemplateMessage(waPhoneNumber, {
                templateName: FOUNDING_WELCOME_TEMPLATE_NAME,
                languageCode,
            });
            if (sendRes.success) {
                sendOk = true;
                break;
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

        if (!sendOk) {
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
            return true;
        }

        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: {
                foundingWelcomeSentAt: new Date(),
                foundingFlowStep: FOUNDING_STEP.welcomeSent,
            },
        });
        return true;
    }

    const activeStep = (conv.foundingFlowStep || FOUNDING_STEP.welcomeSent) as FoundingStep;

    /** Funnel steps */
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
            `I'm not sure what you meant. Do you want to see founding member benefits? Reply with the word "benefits". If you already read the welcome message and want to reserve a spot, say "confirm" or "reserve".`
        );
        return true;
    }

    if (activeStep === FOUNDING_STEP.benefitsShown) {
        if (matchesConfirmIntent(text, replyId)) {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                'What is your full name? (letters and spaces only, 2–60 characters)'
            );
            await prisma.whatsAppConversation.update({
                where: { id: conversationId },
                data: { foundingFlowStep: FOUNDING_STEP.awaitingName },
            });
            return true;
        }
        if (matchesBenefitsIntent(text, replyId)) {
            await sendBenefitsWithConfirmCta(waPhoneNumber);
            return true;
        }
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            'To reserve your founding-member spot, reply "confirm" or "reserve", or tap "Confirm my spot" on the benefits message. If you meant something else, reply with one short sentence describing what you want.'
        );
        return true;
    }

    if (activeStep === FOUNDING_STEP.awaitingName) {
        if (!text) {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                'Please reply with your full name as text (letters and spaces, 2–60 characters).'
            );
            return true;
        }
        if (!isValidWaitlistName(text)) {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                'That name does not look valid. Please send your full name using letters and spaces only (2–60 characters).'
            );
            return true;
        }
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: {
                foundingDraftName: text.trim(),
                foundingFlowStep: FOUNDING_STEP.awaitingGender,
            },
        });
        await sendGenderQuestion(waPhoneNumber);
        return true;
    }

    if (activeStep === FOUNDING_STEP.awaitingGender) {
        const g = parseGenderFromInteractive(replyId) || parseGenderFromText(text);
        if (!g) {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                'Please tap Male, Female, or Other — or reply with exactly one of those words.'
            );
            await sendGenderQuestion(waPhoneNumber);
            return true;
        }
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: {
                foundingDraftGender: g,
                foundingFlowStep: FOUNDING_STEP.awaitingAge,
            },
        });
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            'What is your age? Reply with a whole number (for example, 28).'
        );
        return true;
    }

    if (activeStep === FOUNDING_STEP.awaitingAge) {
        const age = parseAge(text);
        if (age === null) {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                'I did not catch a valid age. Please reply with your age as a whole number between 13 and 120 (for example, 28).'
            );
            return true;
        }
        const name = conv.foundingDraftName?.trim();
        const gender = conv.foundingDraftGender;
        if (!name || !gender) {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                'Something was missing from your details. Let us restart from your name — what is your full name?'
            );
            await prisma.whatsAppConversation.update({
                where: { id: conversationId },
                data: { foundingFlowStep: FOUNDING_STEP.awaitingName, foundingDraftGender: null, foundingDraftAge: null },
            });
            return true;
        }

        await prisma.$transaction([
            prisma.waitlistUser.upsert({
                where: { phoneNumber: waPhoneNumber },
                create: {
                    phoneNumber: waPhoneNumber,
                    name,
                    gender,
                    age,
                    resonance: [],
                    foundingCohortReservedAt: new Date(),
                },
                update: {
                    name,
                    gender,
                    age,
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
        return true;
    }

    await sendWhatsAppTextMessage(
        waPhoneNumber,
        'I am not sure where you are in the founding-member flow. Reply "benefits" to see perks, "confirm" or "reserve" to hold a spot, or send one short sentence describing what you need.'
    );
    return true;
}

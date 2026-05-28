import { prisma } from '@/lib/prisma/db';
import { ONBOARDING_QUESTIONS } from '@/lib/data/onboardingQuestions';
import { QUIZ_SCREENS } from '@/lib/data/quizQuestions';
import {
    completeOnboardingWithResponses,
    getNextOnboardingQuestion,
    mapOnboardingAnswer,
    normalizeStoredOnboardingResponses,
    saveOnboardingAnswer,
} from '@/lib/onboarding/service';
import { detectAuthIntent, detectPhoneChoice, generateAssistantReply, mapAnswerToOptionWithAi } from '@/lib/whatsapp/openai';
import { createOtpForPhone, maskPhoneNumber, verifyOtpForPhone } from '@/lib/whatsapp/otp';
import { buildPhoneCandidates, isLikelyValidPhone, normalizePhoneToE164 } from '@/lib/whatsapp/phone';
import {
    sendWhatsAppCatalogMessage,
    sendWhatsAppListMessage,
    sendWhatsAppReplyButtons,
    sendWhatsAppTextMessage,
} from '@/lib/whatsapp/sendWhatsapp';
import { isAutomationPausedForConversation } from '@/lib/whatsapp/adminPresence';

export interface IncomingWhatsappMessage {
    from: string;
    text?: string;
    messageId?: string;
    interactiveReplyId?: string;
    interactiveReplyTitle?: string;
    messageType?: string;
}

type ConversationState =
    | 'website_quiz_in_progress'
    | 'awaiting_auth_intent'
    | 'awaiting_phone_choice'
    | 'awaiting_different_phone_number'
    | 'awaiting_otp_for_different_phone'
    | 'awaiting_name_for_signup'
    | 'onboarding_in_progress'
    | 'completed';

const AUTH_INTENT_SIGNUP = 'signup';
const AUTH_INTENT_LOGIN = 'login';
const PHONE_CHOICE_CURRENT = 'current';
const PHONE_CHOICE_DIFFERENT = 'different';

const extractText = (incoming: IncomingWhatsappMessage): string => {
    const direct = incoming.text?.trim();
    if (direct) {
        return direct;
    }
    const interactiveTitle = incoming.interactiveReplyTitle?.trim();
    if (interactiveTitle) {
        return interactiveTitle;
    }
    return '';
};

const isRestartCommand = (text: string): boolean => {
    return /^(restart|reset|start over|start again)$/i.test(text.trim());
};

const isCatalogIntent = (text: string): boolean => {
    return /(catalog|products|supplement|kit options|show items|show catalog)/i.test(text);
};

const normalizeState = (state: string | null | undefined): ConversationState => {
    const validStates: ConversationState[] = [
        'website_quiz_in_progress',
        'awaiting_auth_intent',
        'awaiting_phone_choice',
        'awaiting_different_phone_number',
        'awaiting_otp_for_different_phone',
        'awaiting_name_for_signup',
        'onboarding_in_progress',
        'completed',
    ];

    if (state && validStates.includes(state as ConversationState)) {
        return state as ConversationState;
    }
    return 'awaiting_auth_intent';
};

type WebsiteQuizResponses = Record<string, any>;

const WEBSITE_NONE_VALUES = ['None of the above', 'None of these'];
const WEBSITE_SKIP_QUESTION_IDS = new Set(['whatsapp', 'goals']);

const evaluateWebsiteSpecialConditional = (sentinel: string, dependentValue: any): boolean => {
    if (!Array.isArray(dependentValue) || dependentValue.length === 0) return false;
    if (sentinel === '__any_stress__') {
        return dependentValue.some((v: string) => !WEBSITE_NONE_VALUES.includes(v));
    }
    if (sentinel === '__any_concern__') {
        return dependentValue.some((v: string) => !WEBSITE_NONE_VALUES.includes(v));
    }
    if (sentinel === '__includes_other__') {
        return dependentValue.includes('Other');
    }
    if (sentinel === '__any_condition__') {
        return dependentValue.some((v: string) => !WEBSITE_NONE_VALUES.includes(v) && v !== 'Other');
    }
    return false;
};

const getWebsiteVisibleQuestions = (responses: WebsiteQuizResponses) => {
    return QUIZ_SCREENS.flatMap((screen) => {
        return screen.questions
            .filter((question) => !WEBSITE_SKIP_QUESTION_IDS.has(question.id))
            .filter((question) => {
                if (!question.conditional) return true;
                const { dependsOn, value } = question.conditional;
                const dependentValue = responses[dependsOn];

                if (typeof value === 'string' && value.startsWith('__')) {
                    return evaluateWebsiteSpecialConditional(value, dependentValue);
                }

                if (Array.isArray(value)) {
                    if (Array.isArray(dependentValue)) {
                        return dependentValue.some((v: string) => value.includes(v));
                    }
                    return value.includes(dependentValue);
                }
                if (Array.isArray(dependentValue)) {
                    return dependentValue.includes(value);
                }
                if (question.id === 'medicationDetails') {
                    const hasAnyCondition = evaluateWebsiteSpecialConditional(
                        '__any_condition__',
                        responses.diagnosedConditions
                    );
                    return hasAnyCondition && dependentValue === value;
                }
                return dependentValue === value;
            })
            .map((question) => {
                if (question.id === 'breakoutTiming' && responses.gender !== 'Female' && question.options) {
                    return {
                        ...question,
                        options: question.options.filter((option) => option !== 'Around menstrual cycle'),
                    };
                }
                return question;
            });
    });
};

const getWebsiteNextQuestion = (responses: WebsiteQuizResponses) => {
    const visibleQuestions = getWebsiteVisibleQuestions(responses);
    for (let index = 0; index < visibleQuestions.length; index += 1) {
        const question = visibleQuestions[index];
        const answer = responses[question.id];
        const isAnswered =
            answer !== undefined &&
            answer !== null &&
            answer !== '' &&
            (!Array.isArray(answer) || answer.length > 0);
        if (!isAnswered) {
            return { index, total: visibleQuestions.length, question };
        }
    }
    return null;
};

const matchOptionByTextOrIndex = (rawText: string, options: string[]): string | null => {
    const trimmed = rawText.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) {
        const idx = Number(trimmed) - 1;
        if (idx >= 0 && idx < options.length) return options[idx];
    }
    const lower = trimmed.toLowerCase();
    const exact = options.find((opt) => opt.toLowerCase() === lower);
    if (exact) return exact;
    return null;
};

const parseInteractiveWebsiteOption = (
    replyId: string | undefined,
    expectedQuestionId: string,
    options: string[]
): string | null => {
    if (!replyId || !replyId.startsWith('websitequiz:')) return null;
    const [, questionId, optionIndexRaw] = replyId.split(':');
    if (!questionId || questionId !== expectedQuestionId || optionIndexRaw === undefined) return null;
    const optionIndex = Number(optionIndexRaw);
    if (Number.isNaN(optionIndex) || optionIndex < 0 || optionIndex >= options.length) return null;
    return options[optionIndex];
};

const parseWebsiteAnswer = (
    question: { id: string; type: string; options?: string[] },
    text: string,
    interactiveReplyId?: string
): any | null => {
    const raw = text.trim();

    if (question.type === 'single') {
        if (!question.options?.length) return null;
        const fromInteractive = parseInteractiveWebsiteOption(
            interactiveReplyId,
            question.id,
            question.options
        );
        if (fromInteractive) return fromInteractive;
        if (!raw) return null;
        return matchOptionByTextOrIndex(raw, question.options);
    }

    if (question.type === 'multi') {
        if (!question.options?.length) return null;
        if (!raw) return null;
        const tokens = raw.split(',').map((item) => item.trim()).filter(Boolean);
        if (tokens.length === 0) return null;
        const mapped = tokens
            .map((token) => matchOptionByTextOrIndex(token, question.options as string[]))
            .filter(Boolean) as string[];
        if (mapped.length === 0) return null;
        const unique = [...new Set(mapped)];
        if (unique.includes('None of the above')) return ['None of the above'];
        if (unique.includes('None of these')) return ['None of these'];
        return unique.filter((v) => v !== 'None of the above' && v !== 'None of these');
    }

    if (question.type === 'number') {
        if (!raw) return null;
        const parsed = Number(raw);
        if (Number.isNaN(parsed)) return null;
        return parsed;
    }

    if (question.type === 'height') {
        if (!raw) return null;
        const parsed = Number(raw);
        if (Number.isNaN(parsed)) return null;
        return { value: parsed, unit: 'cm', heightInCm: parsed };
    }

    if (!raw) return null;
    return raw;
};

const sendWebsiteQuestion = async (
    waPhoneNumber: string,
    nextQuestion: { index: number; total: number; question: { id: string; question: string; options?: string[]; type: string } }
) => {
    const { question } = nextQuestion;
    const getDescriptiveQuestionText = (rawQuestion: string) => {
        const trimmed = rawQuestion.trim();
        if (/^height$/i.test(trimmed)) return 'What is your height?';
        if (/^weight\s*\(kg\)$/i.test(trimmed) || /^weight$/i.test(trimmed)) return 'What is your weight in kg?';
        return trimmed;
    };
    const promptText = getDescriptiveQuestionText(question.question);
    const header = promptText;
    if (!question.options?.length) {
        await sendWhatsAppTextMessage(waPhoneNumber, header);
        return;
    }

    if (question.type === 'single' && question.options.length <= 3) {
        await sendWhatsAppReplyButtons(
            waPhoneNumber,
            header,
            question.options.map((option, optionIndex) => ({
                id: `websitequiz:${question.id}:${optionIndex}`,
                title: option,
            })),
            'Tap an option below'
        );
        return;
    }

    if (question.type === 'single' && question.options.length > 3) {
        await sendWhatsAppListMessage(waPhoneNumber, {
            headerText: `Select an option`,
            bodyText: header,
            footerText: 'Select one option',
            buttonText: 'Choose',
            sections: [
                {
                    title: 'Options',
                    rows: question.options.map((option, optionIndex) => ({
                        id: `websitequiz:${question.id}:${optionIndex}`,
                        title: option,
                        description: `Option ${optionIndex + 1}`,
                    })),
                },
            ],
        });
        return;
    }

    const optionsText = question.options.map((opt, i) => `${i + 1}. ${opt}`).join('\n');
    const hint =
        question.type === 'multi'
            ? '\nReply with option numbers separated by comma (example: 1,3).'
            : '\nReply with option number (example: 2).';
    await sendWhatsAppTextMessage(waPhoneNumber, `${header}\n\n${optionsText}${hint}`);
};

const continueWebsiteQuiz = async (conversationId: string, waPhoneNumber: string, responses: WebsiteQuizResponses) => {
    const next = getWebsiteNextQuestion(responses);
    if (!next) {
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: {
                state: 'completed',
                onboardingResponses: responses,
                onboardingCursor: 0,
            },
        });
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            'Thank you. Questionnaire completed successfully.'
        );
        return;
    }

    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: {
            state: 'website_quiz_in_progress',
            onboardingResponses: responses,
            onboardingCursor: next.index,
        },
    });
    await sendWebsiteQuestion(waPhoneNumber, next);
};

const loadWebsiteQuizSeedResponsesForWhatsAppNumber = async (
    waPhoneNumber: string
): Promise<{ userId: string; responses: WebsiteQuizResponses } | null> => {
    const candidates = buildPhoneCandidates(waPhoneNumber);
    const normalizedWa = normalizePhoneToE164(waPhoneNumber) || waPhoneNumber;
    if (candidates.length === 0) {
        const created = await prisma.user.create({
            data: {
                phoneNumber: normalizedWa,
                whatsappNumber: normalizedWa,
                name: 'WhatsApp User',
                hasCompletedOnboarding: false,
            },
            select: { id: true },
        });
        return { userId: created.id, responses: {} };
    }

    const user = await prisma.user.findFirst({
        where: {
            OR: [
                { whatsappNumber: { in: candidates } },
                { phoneNumber: { in: candidates } },
            ],
        },
        select: {
            id: true,
            name: true,
            age: true,
            gender: true,
            quizResponses: {
                where: { section: 'lifestyle' },
                select: { questionId: true, answer: true },
            },
        },
    });

    if (!user) {
        const created = await prisma.user.create({
            data: {
                phoneNumber: normalizedWa,
                whatsappNumber: normalizedWa,
                name: 'WhatsApp User',
                hasCompletedOnboarding: false,
            },
            select: { id: true },
        });
        return { userId: created.id, responses: {} };
    }

    const responses: WebsiteQuizResponses = {};
    if (user.name) responses.name = user.name;
    if (typeof user.age === 'number') responses.age = user.age;
    if (user.gender) responses.gender = user.gender;

    for (const row of user.quizResponses) {
        responses[row.questionId] = row.answer;
    }

    return { userId: user.id, responses };
};

const findUserByPhone = async (phoneInput: string) => {
    const candidates = buildPhoneCandidates(phoneInput);
    if (candidates.length === 0) {
        return null;
    }

    return prisma.user.findFirst({
        where: {
            phoneNumber: {
                in: candidates,
            },
        },
    });
};

const sendAuthPrompt = async (to: string) => {
    await sendWhatsAppReplyButtons(to, 'Welcome to Uveraa. Please choose an option to continue:', [
        { id: 'auth_intent:signup', title: 'Sign up' },
        { id: 'auth_intent:login', title: 'Login' },
    ]);
};

const sendPhoneChoicePrompt = async (to: string) => {
    await sendWhatsAppReplyButtons(
        to,
        'Would you like to use this WhatsApp number for authentication, or a different number?',
        [
            { id: 'auth_phone:current', title: 'Current number' },
            { id: 'auth_phone:different', title: 'Different number' },
        ]
    );
};

const sendDifferentNumberPrompt = async (to: string) => {
    await sendWhatsAppTextMessage(
        to,
        'Please share the mobile number with country code (example: +919876543210). We will send an OTP to that number.'
    );
};

const sendNamePrompt = async (to: string) => {
    await sendWhatsAppTextMessage(
        to,
        'Please share your full name to create your account. (Only letters and spaces, 2-60 characters)'
    );
};

const sendOtpPrompt = async (to: string, phoneNumber: string) => {
    await sendWhatsAppTextMessage(
        to,
        `OTP sent to ${maskPhoneNumber(phoneNumber)}. Please reply with the 6-digit OTP on this chat.`
    );
};

const sendOnboardingQuestion = async (
    to: string,
    questionIndex: number,
    question: (typeof ONBOARDING_QUESTIONS)[number]
) => {
    const bodyText = `Question ${questionIndex + 1}/${ONBOARDING_QUESTIONS.length}\n${question.question}`;

    if (question.options.length <= 3) {
        await sendWhatsAppReplyButtons(
            to,
            bodyText,
            question.options.map((option, optionIndex) => ({
                id: `onboarding:${question.id}:${optionIndex}`,
                title: option,
            })),
            'Tap an option below'
        );
        return;
    }

    await sendWhatsAppListMessage(to, {
        headerText: `Question ${questionIndex + 1}`,
        bodyText,
        footerText: 'Select one option',
        buttonText: 'Choose',
        sections: [
            {
                title: 'Options',
                rows: question.options.map((option, optionIndex) => ({
                    id: `onboarding:${question.id}:${optionIndex}`,
                    title: option,
                    description: `Option ${optionIndex + 1}`,
                })),
            },
        ],
    });
};

const sendCompletionMessage = async (to: string, name?: string | null) => {
    await sendWhatsAppTextMessage(
        to,
        `Thanks${name ? ` ${name}` : ''}, your onboarding is complete. You can now ask health questions, check your progress, or request your reports here on WhatsApp.`
    );
};

const resetConversation = async (waPhoneNumber: string) => {
    const enrolled = await prisma.waitlistUser.findFirst({
        where: { phoneNumber: waPhoneNumber, foundingCohortReservedAt: { not: null } },
        select: { id: true },
    });

    await prisma.whatsAppConversation.upsert({
        where: { waPhoneNumber },
        create: {
            waPhoneNumber,
            state: 'website_quiz_in_progress',
            onboardingCursor: -1,
            onboardingResponses: {},
        },
        update: {
            state: 'website_quiz_in_progress',
            authIntent: null,
            authPhoneChoice: null,
            draftPhoneNumber: null,
            draftName: null,
            onboardingCursor: -1,
            onboardingResponses: {},
            userId: null,
            context: [],
            lastInboundAt: new Date(),
            ...(enrolled
                ? {
                      foundingFlowStep: 'waitlist_done',
                      foundingDraftName: null,
                      foundingDraftGender: null,
                      foundingDraftAge: null,
                  }
                : {
                      foundingWelcomeSentAt: null,
                      foundingFlowStep: null,
                      foundingDraftName: null,
                      foundingDraftGender: null,
                      foundingDraftAge: null,
                  }),
        },
    });
};

const getOrCreateConversation = async (waPhoneNumber: string) => {
    const existing = await prisma.whatsAppConversation.findUnique({
        where: { waPhoneNumber },
        include: { user: true },
    });

    if (existing) {
        return existing;
    }

    return prisma.whatsAppConversation.create({
        data: {
            waPhoneNumber,
            state: 'website_quiz_in_progress',
            onboardingCursor: -1,
            onboardingResponses: {},
            lastInboundAt: new Date(),
        },
        include: { user: true },
    });
};

const updateConversationContext = async (
    conversationId: string,
    event: { role: 'user' | 'assistant'; text: string }
) => {
    const conversation = await prisma.whatsAppConversation.findUnique({
        where: { id: conversationId },
        select: { context: true },
    });

    const history = Array.isArray(conversation?.context) ? conversation.context : [];
    const nextHistory = [...history, { role: event.role, text: event.text, at: new Date().toISOString() }].slice(-20);

    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: { context: nextHistory },
    });
};

const parseInteractiveAuthIntent = (replyId?: string): 'signup' | 'login' | null => {
    if (!replyId) {
        return null;
    }
    if (replyId === 'auth_intent:signup') {
        return 'signup';
    }
    if (replyId === 'auth_intent:login') {
        return 'login';
    }
    return null;
};

const parseInteractivePhoneChoice = (replyId?: string): 'current' | 'different' | null => {
    if (!replyId) {
        return null;
    }
    if (replyId === 'auth_phone:current') {
        return 'current';
    }
    if (replyId === 'auth_phone:different') {
        return 'different';
    }
    return null;
};

const parseInteractiveOnboardingOption = (
    replyId: string | undefined,
    expectedQuestionId: string
): { matched: true; value: string } | { matched: false } => {
    if (!replyId || !replyId.startsWith('onboarding:')) {
        return { matched: false };
    }

    const [, questionId, optionIndexRaw] = replyId.split(':');
    if (!questionId || !optionIndexRaw || questionId !== expectedQuestionId) {
        return { matched: false };
    }

    const question = ONBOARDING_QUESTIONS.find((item) => item.id === questionId);
    if (!question) {
        return { matched: false };
    }

    const optionIndex = Number(optionIndexRaw);
    if (Number.isNaN(optionIndex) || optionIndex < 0 || optionIndex >= question.options.length) {
        return { matched: false };
    }

    return {
        matched: true,
        value: question.options[optionIndex],
    };
};

const continueOnboarding = async (conversationId: string, waPhoneNumber: string, userId: string) => {
    const questionnaire = await prisma.questionnaireResponse.findUnique({
        where: { userId },
        select: { responses: true },
    });
    const storedResponses = normalizeStoredOnboardingResponses(questionnaire?.responses);
    const nextQuestion = getNextOnboardingQuestion(storedResponses);

    if (!nextQuestion) {
        await completeOnboardingWithResponses(userId, storedResponses);
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { name: true },
        });

        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: {
                state: 'completed',
                onboardingCursor: ONBOARDING_QUESTIONS.length,
                onboardingResponses: storedResponses,
            },
        });

        await sendCompletionMessage(waPhoneNumber, user?.name);
        return;
    }

    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: {
            state: 'onboarding_in_progress',
            onboardingCursor: nextQuestion.index,
            onboardingResponses: storedResponses,
        },
    });

    await sendOnboardingQuestion(waPhoneNumber, nextQuestion.index, nextQuestion.question);
};

const postAuthentication = async (conversationId: string, waPhoneNumber: string, userId: string) => {
    const user = await prisma.user.findUnique({
        where: { id: userId },
    });

    if (!user) {
        await sendWhatsAppTextMessage(waPhoneNumber, 'We could not find your account. Please type "restart" to try again.');
        return;
    }

    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: {
            userId: user.id,
            authPhoneChoice: null,
            draftPhoneNumber: null,
            draftName: null,
        },
    });

    if (user.hasCompletedOnboarding) {
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: { state: 'completed' },
        });

        await sendWhatsAppTextMessage(
            waPhoneNumber,
            `Welcome back${user.name ? ` ${user.name}` : ''}. Your onboarding is already complete. How can I help you today?`
        );
        return;
    }

    await sendWhatsAppTextMessage(waPhoneNumber, 'Great, you are authenticated. Let’s complete your onboarding.');
    await continueOnboarding(conversationId, waPhoneNumber, user.id);
};

const handleCurrentNumberAuth = async (options: {
    conversationId: string;
    waPhoneNumber: string;
    authIntent: 'signup' | 'login';
}) => {
    const user = await findUserByPhone(options.waPhoneNumber);

    if (options.authIntent === AUTH_INTENT_LOGIN) {
        if (!user) {
            await prisma.whatsAppConversation.update({
                where: { id: options.conversationId },
                data: {
                    state: 'awaiting_auth_intent',
                    authIntent: null,
                },
            });

            await sendWhatsAppTextMessage(
                options.waPhoneNumber,
                'No account found for this number. Please choose Sign up to create a new account.'
            );
            await sendAuthPrompt(options.waPhoneNumber);
            return;
        }

        await postAuthentication(options.conversationId, options.waPhoneNumber, user.id);
        return;
    }

    if (user) {
        await sendWhatsAppTextMessage(
            options.waPhoneNumber,
            'An account already exists on this number. Continuing with login.'
        );
        await postAuthentication(options.conversationId, options.waPhoneNumber, user.id);
        return;
    }

    await prisma.whatsAppConversation.update({
        where: { id: options.conversationId },
        data: {
            state: 'awaiting_name_for_signup',
            draftPhoneNumber: normalizePhoneToE164(options.waPhoneNumber) || `+${options.waPhoneNumber}`,
        },
    });

    await sendNamePrompt(options.waPhoneNumber);
};

const sendOtpToPhone = async (phoneNumber: string, code: string) => {
    await sendWhatsAppTextMessage(phoneNumber, `Your Uveraa OTP is ${code}. It expires in 10 minutes.`);
};

const extractOtp = (message: string): string | null => {
    const match = message.match(/\b(\d{6})\b/);
    return match ? match[1] : null;
};

const isValidName = (name: string): boolean => {
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 60) {
        return false;
    }
    return /^[a-zA-Z][a-zA-Z\s.'-]*$/.test(trimmed);
};

const handleAuthenticatedConversation = async (options: {
    conversationId: string;
    waPhoneNumber: string;
    userId: string;
    incomingText: string;
}) => {
    const user = await prisma.user.findUnique({
        where: { id: options.userId },
        select: { name: true },
    });

    const conversationRow = await prisma.whatsAppConversation.findUnique({
        where: { id: options.conversationId },
        select: { context: true },
    });

    if (isCatalogIntent(options.incomingText)) {
        const catalogId = process.env.WHATSAPP_CATALOG_ID;
        const retailerId = process.env.WHATSAPP_DEFAULT_PRODUCT_RETAILER_ID;

        if (catalogId && retailerId) {
            await sendWhatsAppCatalogMessage(options.waPhoneNumber, {
                catalogId,
                headerText: 'Uveraa Catalog',
                bodyText: 'Here are recommended products from our catalog.',
                footerText: 'Tap a product to view details',
                sections: [
                    {
                        title: 'Recommended',
                        productRetailerIds: [retailerId],
                    },
                ],
            });
            return;
        }

        await sendWhatsAppTextMessage(
            options.waPhoneNumber,
            'Catalog is not configured yet. Please set WHATSAPP_CATALOG_ID and WHATSAPP_DEFAULT_PRODUCT_RETAILER_ID.'
        );
        return;
    }

    const aiReply = await generateAssistantReply({
        userMessage: options.incomingText,
        userName: user?.name,
        conversationContext: conversationRow?.context,
    });

    const fallbackReply =
        'I can help with onboarding progress, account support, supplement catalog, and general health guidance. Tell me what you need.';

    const message = aiReply || fallbackReply;
    await sendWhatsAppTextMessage(options.waPhoneNumber, message);
    await updateConversationContext(options.conversationId, { role: 'assistant', text: message });
};

const handleOnboardingReply = async (options: {
    conversationId: string;
    waPhoneNumber: string;
    userId: string;
    incomingText: string;
    interactiveReplyId?: string;
}) => {
    const questionnaire = await prisma.questionnaireResponse.findUnique({
        where: { userId: options.userId },
        select: { responses: true },
    });
    const storedResponses = normalizeStoredOnboardingResponses(questionnaire?.responses);
    const nextQuestion = getNextOnboardingQuestion(storedResponses);

    if (!nextQuestion) {
        await continueOnboarding(options.conversationId, options.waPhoneNumber, options.userId);
        return;
    }

    const interactiveOption = parseInteractiveOnboardingOption(options.interactiveReplyId, nextQuestion.question.id);
    let selectedAnswer: string | null = null;

    if (interactiveOption.matched) {
        selectedAnswer = interactiveOption.value;
    } else {
        const mapped = mapOnboardingAnswer(nextQuestion.question.id, options.incomingText);
        if (mapped.valid) {
            selectedAnswer = mapped.value;
        } else {
            selectedAnswer = await mapAnswerToOptionWithAi(
                options.incomingText,
                nextQuestion.question.question,
                nextQuestion.question.options
            );
        }
    }

    if (!selectedAnswer) {
        await sendWhatsAppTextMessage(
            options.waPhoneNumber,
            'I could not map that answer to an option. Please select from the listed options.'
        );
        await sendOnboardingQuestion(options.waPhoneNumber, nextQuestion.index, nextQuestion.question);
        return;
    }

    const saved = await saveOnboardingAnswer(options.userId, nextQuestion.question.id, selectedAnswer);
    if (!saved.success) {
        await sendWhatsAppTextMessage(options.waPhoneNumber, saved.error);
        await sendOnboardingQuestion(options.waPhoneNumber, nextQuestion.index, nextQuestion.question);
        return;
    }

    await prisma.whatsAppConversation.update({
        where: { id: options.conversationId },
        data: {
            onboardingResponses: saved.responses,
            onboardingCursor: nextQuestion.index + 1,
        },
    });

    await continueOnboarding(options.conversationId, options.waPhoneNumber, options.userId);
};

export const handleIncomingWhatsAppMessage = async (incoming: IncomingWhatsappMessage) => {
    const waPhoneNumber = normalizePhoneToE164(incoming.from) || `+${incoming.from.replace(/\D/g, '')}`;
    const incomingText = extractText(incoming);

    if (!waPhoneNumber || waPhoneNumber === '+') {
        return;
    }

    if (!incomingText && !incoming.interactiveReplyId) {
        await sendWhatsAppTextMessage(waPhoneNumber, 'Please send a text message so I can assist you.');
        return;
    }

    if (isRestartCommand(incomingText)) {
        await resetConversation(waPhoneNumber);
        await sendWhatsAppTextMessage(waPhoneNumber, 'Conversation restarted.');
        return;
    }

    const conversation = await getOrCreateConversation(waPhoneNumber);
    await prisma.whatsAppConversation.update({
        where: { id: conversation.id },
        data: {
            lastInboundAt: new Date(),
        },
    });

    await updateConversationContext(conversation.id, {
        role: 'user',
        text: incomingText || incoming.interactiveReplyTitle || incoming.messageType || 'message',
    });

    if (isAutomationPausedForConversation(conversation.id)) {
        return;
    }

    const state = normalizeState(conversation.state);

    const websiteStates: ConversationState[] = [
        'website_quiz_in_progress',
        'awaiting_auth_intent',
        'awaiting_phone_choice',
        'awaiting_different_phone_number',
        'awaiting_otp_for_different_phone',
        'awaiting_name_for_signup',
        'onboarding_in_progress',
    ];

    if (websiteStates.includes(state)) {
        const conversationResponses = (
            conversation.onboardingResponses &&
            typeof conversation.onboardingResponses === 'object' &&
            !Array.isArray(conversation.onboardingResponses)
        )
            ? (conversation.onboardingResponses as Record<string, any>)
            : {};

        const shouldHydrateFromWebsiteProfile = Object.keys(conversationResponses).length === 0;
        let existingResponses: Record<string, any> = conversationResponses;

        if (shouldHydrateFromWebsiteProfile) {
            const seed = await loadWebsiteQuizSeedResponsesForWhatsAppNumber(waPhoneNumber);
            if (!seed) {
                await continueWebsiteQuiz(conversation.id, waPhoneNumber, {});
                return;
            }

            existingResponses = seed.responses;
            await prisma.whatsAppConversation.update({
                where: { id: conversation.id },
                data: {
                    userId: seed.userId,
                    onboardingResponses: existingResponses,
                    state: 'website_quiz_in_progress',
                },
            });
        }

        const isFirstQuestionTrigger =
            state === 'website_quiz_in_progress' &&
            (conversation.onboardingCursor ?? -1) < 0;

        if (state !== 'website_quiz_in_progress' || isFirstQuestionTrigger) {
            await continueWebsiteQuiz(conversation.id, waPhoneNumber, existingResponses);
            return;
        }

        const next = getWebsiteNextQuestion(existingResponses);
        if (!next) {
            await continueWebsiteQuiz(conversation.id, waPhoneNumber, existingResponses);
            return;
        }

        const parsedAnswer = parseWebsiteAnswer(
            next.question,
            incomingText,
            incoming.interactiveReplyId
        );
        if (parsedAnswer === null) {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                'Please reply in the expected format for this question.'
            );
            await sendWebsiteQuestion(waPhoneNumber, next);
            return;
        }

        const updatedResponses: Record<string, any> = {
            ...existingResponses,
            [next.question.id]: parsedAnswer,
        };

        if (next.question.id === 'currentSupplements') {
            const supplements = Array.isArray(parsedAnswer) ? parsedAnswer : [];
            if (!supplements.includes('Other')) {
                delete updatedResponses.currentSupplementsOtherDetails;
            }
        }

        await continueWebsiteQuiz(conversation.id, waPhoneNumber, updatedResponses);
        return;
    }

    if (state === 'awaiting_auth_intent') {
        const fromInteractive = parseInteractiveAuthIntent(incoming.interactiveReplyId);
        const intent = fromInteractive || (await detectAuthIntent(incomingText));

        if (intent === 'unknown') {
            await sendWhatsAppTextMessage(waPhoneNumber, 'Please choose whether you want to Sign up or Login.');
            await sendAuthPrompt(waPhoneNumber);
            return;
        }

        await prisma.whatsAppConversation.update({
            where: { id: conversation.id },
            data: {
                state: 'awaiting_phone_choice',
                authIntent: intent,
                authPhoneChoice: null,
                draftPhoneNumber: null,
                draftName: null,
            },
        });

        await sendPhoneChoicePrompt(waPhoneNumber);
        return;
    }

    if (state === 'awaiting_phone_choice') {
        const fromInteractive = parseInteractivePhoneChoice(incoming.interactiveReplyId);
        const choice = fromInteractive || (await detectPhoneChoice(incomingText));
        const authIntent = conversation.authIntent === AUTH_INTENT_LOGIN ? AUTH_INTENT_LOGIN : AUTH_INTENT_SIGNUP;

        if (choice === 'unknown') {
            await sendWhatsAppTextMessage(waPhoneNumber, 'Please choose Current number or Different number.');
            await sendPhoneChoicePrompt(waPhoneNumber);
            return;
        }

        if (choice === PHONE_CHOICE_CURRENT) {
            await prisma.whatsAppConversation.update({
                where: { id: conversation.id },
                data: {
                    authPhoneChoice: PHONE_CHOICE_CURRENT,
                },
            });

            await handleCurrentNumberAuth({
                conversationId: conversation.id,
                waPhoneNumber,
                authIntent,
            });
            return;
        }

        await prisma.whatsAppConversation.update({
            where: { id: conversation.id },
            data: {
                state: 'awaiting_different_phone_number',
                authPhoneChoice: PHONE_CHOICE_DIFFERENT,
                draftPhoneNumber: null,
            },
        });

        await sendDifferentNumberPrompt(waPhoneNumber);
        return;
    }

    if (state === 'awaiting_different_phone_number') {
        if (!isLikelyValidPhone(incomingText)) {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                'That phone number looks invalid. Please provide a valid number with country code.'
            );
            return;
        }

        const normalizedPhone = normalizePhoneToE164(incomingText);
        if (!normalizedPhone) {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                'That phone number looks invalid. Please provide a valid number with country code.'
            );
            return;
        }

        const authIntent = conversation.authIntent === AUTH_INTENT_LOGIN ? AUTH_INTENT_LOGIN : AUTH_INTENT_SIGNUP;
        const otp = await createOtpForPhone({
            phoneNumber: normalizedPhone,
            purpose: authIntent,
            conversationId: conversation.id,
        });

        await sendOtpToPhone(normalizedPhone, otp.code);

        await prisma.whatsAppConversation.update({
            where: { id: conversation.id },
            data: {
                state: 'awaiting_otp_for_different_phone',
                draftPhoneNumber: normalizedPhone,
            },
        });

        await sendOtpPrompt(waPhoneNumber, normalizedPhone);
        return;
    }

    if (state === 'awaiting_otp_for_different_phone') {
        const otpCode = extractOtp(incomingText);
        if (!otpCode) {
            await sendWhatsAppTextMessage(waPhoneNumber, 'Please share the 6-digit OTP.');
            return;
        }

        if (!conversation.draftPhoneNumber) {
            await prisma.whatsAppConversation.update({
                where: { id: conversation.id },
                data: {
                    state: 'awaiting_different_phone_number',
                },
            });
            await sendDifferentNumberPrompt(waPhoneNumber);
            return;
        }

        const verification = await verifyOtpForPhone({
            phoneNumber: conversation.draftPhoneNumber,
            code: otpCode,
            conversationId: conversation.id,
        });

        if (!verification.valid) {
            await sendWhatsAppTextMessage(waPhoneNumber, verification.message);
            return;
        }

        const authIntent = conversation.authIntent === AUTH_INTENT_LOGIN ? AUTH_INTENT_LOGIN : AUTH_INTENT_SIGNUP;
        const user = await findUserByPhone(conversation.draftPhoneNumber);

        if (authIntent === AUTH_INTENT_LOGIN) {
            if (!user) {
                await prisma.whatsAppConversation.update({
                    where: { id: conversation.id },
                    data: {
                        state: 'awaiting_auth_intent',
                        authIntent: null,
                        authPhoneChoice: null,
                        draftPhoneNumber: null,
                    },
                });
                await sendWhatsAppTextMessage(
                    waPhoneNumber,
                    'No account exists for that number. Please choose Sign up to create one.'
                );
                await sendAuthPrompt(waPhoneNumber);
                return;
            }

            await postAuthentication(conversation.id, waPhoneNumber, user.id);
            return;
        }

        if (user) {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                'An account already exists for that number. Continuing with login.'
            );
            await postAuthentication(conversation.id, waPhoneNumber, user.id);
            return;
        }

        await prisma.whatsAppConversation.update({
            where: { id: conversation.id },
            data: {
                state: 'awaiting_name_for_signup',
            },
        });
        await sendNamePrompt(waPhoneNumber);
        return;
    }

    if (state === 'awaiting_name_for_signup') {
        if (!conversation.draftPhoneNumber) {
            await prisma.whatsAppConversation.update({
                where: { id: conversation.id },
                data: {
                    state: 'awaiting_phone_choice',
                },
            });
            await sendPhoneChoicePrompt(waPhoneNumber);
            return;
        }

        if (!isValidName(incomingText)) {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                'Name looks invalid. Please enter a valid full name using letters and spaces only.'
            );
            return;
        }

        const trimmedName = incomingText.trim();
        let user = await findUserByPhone(conversation.draftPhoneNumber);

        if (!user) {
            user = await prisma.user.create({
                data: {
                    name: trimmedName,
                    phoneNumber: conversation.draftPhoneNumber,
                    whatsappNumber: waPhoneNumber,
                    hasCompletedOnboarding: false,
                },
            });
        }

        await prisma.whatsAppConversation.update({
            where: { id: conversation.id },
            data: {
                draftName: trimmedName,
            },
        });

        await postAuthentication(conversation.id, waPhoneNumber, user.id);
        return;
    }

    if (state === 'onboarding_in_progress') {
        if (!conversation.userId) {
            await prisma.whatsAppConversation.update({
                where: { id: conversation.id },
                data: {
                    state: 'awaiting_auth_intent',
                },
            });
            await sendAuthPrompt(waPhoneNumber);
            return;
        }

        await handleOnboardingReply({
            conversationId: conversation.id,
            waPhoneNumber,
            userId: conversation.userId,
            incomingText,
            interactiveReplyId: incoming.interactiveReplyId,
        });
        return;
    }

    if (state === 'completed') {
        if (!conversation.userId) {
            await prisma.whatsAppConversation.update({
                where: { id: conversation.id },
                data: {
                    state: 'awaiting_auth_intent',
                },
            });
            await sendAuthPrompt(waPhoneNumber);
            return;
        }

        await handleAuthenticatedConversation({
            conversationId: conversation.id,
            waPhoneNumber,
            userId: conversation.userId,
            incomingText,
        });
        return;
    }

    await sendAuthPrompt(waPhoneNumber);
};

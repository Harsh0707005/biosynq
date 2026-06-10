/**
 * Uveraa WhatsApp AI Sales Agent — Main Conversation Handler
 *
 * Replaces the old template-based / rigid-state flow with an intelligent,
 * segment-aware, empathetic sales agent powered by Anthropic Claude.
 *
 * States:
 *   sales_chat               — AI-driven general conversation
 *   questionnaire_in_progress — Collecting health data via conversational quiz
 *   awaiting_blood_report    — Guiding blood work (upload or book)
 *   escalated                — Human team intervention required
 *   completed                — Active user (kit phase, ongoing support)
 */

import { prisma } from '@/lib/prisma/db';
import { normalizePhoneToE164 } from '@/lib/whatsapp/phone';
import { buildPhoneCandidates } from '@/lib/whatsapp/phone';
import {
    sendWhatsAppTextMessage,
    sendWhatsAppReplyButtons,
    sendWhatsAppListMessage,
} from '@/lib/whatsapp/sendWhatsapp';
import { isAutomationPausedForConversation } from '@/lib/whatsapp/adminPresence';
import {
    generateSalesReply,
    extractAction,
    generateQuestionnaireMessage,
    mapAnswerToOption,
    mapMultiAnswer,
    detectSegment,
    buildTurns,
    buildContext,
    compressContextIfNeeded,
    type AgentReply,
} from '@/lib/whatsapp/aiEngine';
import { JourneyPhase } from '@/lib/whatsapp/uveraaSystemPrompt';
import { QUIZ_SCREENS } from '@/lib/data/quizQuestions';
import { Prisma } from '@prisma/client';

const toJson = (v: unknown): Prisma.InputJsonValue => v as Prisma.InputJsonValue;

// ---------------------------------------------------------------------------
// Send an AgentReply — routes to buttons / list / plain text automatically
// ---------------------------------------------------------------------------

const sendAgentReply = async (waPhoneNumber: string, reply: AgentReply): Promise<void> => {
    const qr = reply.quickReplies;
    if (qr && qr.length >= 2 && qr.length <= 3) {
        await sendWhatsAppReplyButtons(
            waPhoneNumber,
            reply.text,
            qr.map((title, i) => ({ id: `ai_qr_${i}`, title: title.slice(0, 20) }))
        );
        return;
    }
    if (qr && qr.length > 3) {
        await sendWhatsAppListMessage(waPhoneNumber, {
            bodyText: reply.text,
            buttonText: 'Choose',
            sections: [{
                title: 'Options',
                rows: qr.slice(0, 10).map((title, i) => ({
                    id: `ai_qr_${i}`,
                    title: title.slice(0, 24),
                })),
            }],
        });
        return;
    }
    await sendWhatsAppTextMessage(waPhoneNumber, reply.text);
};

export interface IncomingWhatsappMessage {
    from: string;
    text?: string;
    messageId?: string;
    interactiveReplyId?: string;
    interactiveReplyTitle?: string;
    messageType?: string;
    mediaId?: string;
    mediaUrl?: string;
    mediaCaption?: string;
    mediaMimeType?: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const WEBSITE_SKIP_QUESTION_IDS = new Set(['whatsapp', 'goals']);
const NONE_VALUES = new Set(['None of the above', 'None of these']);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const extractText = (incoming: IncomingWhatsappMessage): string => {
    return (
        incoming.text?.trim() ||
        incoming.interactiveReplyTitle?.trim() ||
        ''
    );
};

const isRestartCommand = (text: string) =>
    /^(restart|reset|start over|start again)$/i.test(text.trim());

const isSkipCommand = (text: string) =>
    /^(skip|next|pass)$/i.test(text.trim());

// ---------------------------------------------------------------------------
// Quiz question logic (mirrors website conditional rendering)
// ---------------------------------------------------------------------------

type QuizResponses = Record<string, unknown>;

const evaluateConditional = (
    sentinel: string,
    dependentValue: unknown
): boolean => {
    if (!Array.isArray(dependentValue) || dependentValue.length === 0) return false;
    if (sentinel === '__any_stress__' || sentinel === '__any_concern__') {
        return dependentValue.some((v: string) => !NONE_VALUES.has(v));
    }
    if (sentinel === '__includes_other__') return dependentValue.includes('Other');
    if (sentinel === '__any_condition__') {
        return dependentValue.some((v: string) => !NONE_VALUES.has(v) && v !== 'Other');
    }
    return false;
};

const isQuestionVisible = (
    question: { conditional?: { dependsOn: string; value: unknown } | null },
    responses: QuizResponses
): boolean => {
    if (!question.conditional) return true;
    const { dependsOn, value } = question.conditional;
    const dep = responses[dependsOn];
    if (typeof value === 'string' && value.startsWith('__')) {
        return evaluateConditional(value, dep);
    }
    if (Array.isArray(value)) {
        if (Array.isArray(dep)) return dep.some((v) => (value as string[]).includes(v));
        return (value as string[]).includes(dep as string);
    }
    if (Array.isArray(dep)) return dep.includes(value);
    return dep === value;
};

interface QuizQuestion {
    id: string;
    question: string;
    type: string;
    options?: string[];
    optional?: boolean;
    conditional?: { dependsOn: string; value: unknown } | null;
}

interface QuizItem {
    sectionId: string;
    sectionTitle: string;
    question: QuizQuestion;
    overallIndex: number;
}

/** Flat list of all visible questions given current responses */
const getVisibleQuestions = (responses: QuizResponses): QuizItem[] => {
    const items: QuizItem[] = [];
    let idx = 0;
    for (const screen of QUIZ_SCREENS) {
        for (const q of screen.questions) {
            if (WEBSITE_SKIP_QUESTION_IDS.has(q.id)) continue;
            // Adjust breakoutTiming options for males
            const question: QuizQuestion =
                q.id === 'breakoutTiming' && responses.gender !== 'Female' && q.options
                    ? { ...q, options: q.options.filter((o) => o !== 'Around menstrual cycle') }
                    : q;
            if (!isQuestionVisible(question, responses)) continue;
            items.push({
                sectionId: screen.id,
                sectionTitle: screen.title || screen.id,
                question,
                overallIndex: idx++,
            });
        }
    }
    return items;
};

/** Next unanswered question */
const getNextQuestion = (responses: QuizResponses): QuizItem | null => {
    for (const item of getVisibleQuestions(responses)) {
        const ans = responses[item.question.id];
        const answered =
            ans !== undefined &&
            ans !== null &&
            ans !== '' &&
            (!Array.isArray(ans) || ans.length > 0);
        if (!answered) return item;
    }
    return null;
};

// ---------------------------------------------------------------------------
// DB helpers
// ---------------------------------------------------------------------------

const getOrCreateConversation = async (waPhoneNumber: string) => {
    const existing = await prisma.whatsAppConversation.findUnique({
        where: { waPhoneNumber },
        include: { user: true },
    });
    if (existing) return existing;

    return prisma.whatsAppConversation.create({
        data: {
            waPhoneNumber,
            state: 'sales_chat',
            onboardingCursor: -1,
            onboardingResponses: {},
            context: [],
            lastInboundAt: new Date(),
        },
        include: { user: true },
    });
};

const appendContext = async (
    conversationId: string,
    role: 'user' | 'assistant',
    text: string
) => {
    const conv = await prisma.whatsAppConversation.findUnique({
        where: { id: conversationId },
        select: { context: true },
    });
    const history = Array.isArray(conv?.context) ? (conv.context as unknown[]) : [];

    // Append the new turn
    const withNew: unknown[] = [
        ...history,
        { role, text, at: new Date().toISOString() },
    ];

    // Auto-compress if conversation is getting long (summarises old turns, keeps recent verbatim)
    const compressed = await compressContextIfNeeded(withNew);

    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: { context: toJson(compressed) },
    });
};

const getOrCreateUser = async (waPhoneNumber: string) => {
    const candidates = buildPhoneCandidates(waPhoneNumber);
    const normalizedWa = normalizePhoneToE164(waPhoneNumber) || waPhoneNumber;

    if (candidates.length > 0) {
        const existing = await prisma.user.findFirst({
            where: {
                OR: [
                    { whatsappNumber: { in: candidates } },
                    { phoneNumber: { in: candidates } },
                ],
            },
        });
        if (existing) return existing;
    }

    return prisma.user.create({
        data: {
            phoneNumber: normalizedWa,
            whatsappNumber: normalizedWa,
            name: 'WhatsApp User',
            hasCompletedOnboarding: false,
        },
    });
};

// ---------------------------------------------------------------------------
// Save quiz answer to DB (QuizResponse table + conversation onboardingResponses)
// ---------------------------------------------------------------------------

const saveQuizAnswer = async (
    userId: string,
    questionId: string,
    answer: unknown
) => {
    // Prisma doesn't expose composite unique names consistently — use delete+create pattern
    await prisma.quizResponse.deleteMany({ where: { userId, section: 'lifestyle', questionId } });
    await prisma.quizResponse.create({
        data: { userId, section: 'lifestyle', questionId, answer: answer as never },
    });
};

// ---------------------------------------------------------------------------
// Send a quiz question via WhatsApp (buttons / list / text)
// ---------------------------------------------------------------------------

const sendQuizQuestion = async (
    waPhoneNumber: string,
    item: QuizItem,
    aiMessage?: string
): Promise<void> => {
    const { question } = item;

    if (!question.options?.length) {
        await sendWhatsAppTextMessage(waPhoneNumber, aiMessage || question.question);
        return;
    }

    const body = aiMessage || question.question;

    if (question.type === 'single' && question.options.length <= 3) {
        await sendWhatsAppReplyButtons(
            waPhoneNumber,
            body,
            question.options.map((o, i) => ({
                id: `quiz:${question.id}:${i}`,
                title: o.length > 20 ? o.slice(0, 20) : o,
            })),
            'Tap to select'
        );
        return;
    }

    if (question.type === 'single' && question.options.length > 3) {
        await sendWhatsAppListMessage(waPhoneNumber, {
            headerText: item.sectionTitle,
            bodyText: body,
            footerText: 'Select one option',
            buttonText: 'Choose',
            sections: [
                {
                    title: 'Options',
                    rows: question.options.map((o, i) => ({
                        id: `quiz:${question.id}:${i}`,
                        title: o.length > 24 ? o.slice(0, 24) : o,
                        description: `Option ${i + 1}`,
                    })),
                },
            ],
        });
        return;
    }

    // multi / text / number / height
    const opts = question.options.map((o, i) => `${i + 1}. ${o}`).join('\n');
    const hint =
        question.type === 'multi'
            ? '\nReply with numbers separated by comma (e.g., 1,3) or option names'
            : '\nReply with a number or the option text';
    await sendWhatsAppTextMessage(waPhoneNumber, `${body}\n\n${opts}${hint}`);
};

// ---------------------------------------------------------------------------
// Parse interactive button/list reply for quiz
// ---------------------------------------------------------------------------

const parseInteractiveQuizOption = (
    replyId: string | undefined,
    expectedQuestionId: string,
    options: string[]
): string | null => {
    if (!replyId || !replyId.startsWith('quiz:')) return null;
    const parts = replyId.split(':');
    if (parts[1] !== expectedQuestionId) return null;
    const idx = Number(parts[2]);
    if (Number.isNaN(idx) || idx < 0 || idx >= options.length) return null;
    return options[idx];
};

// ---------------------------------------------------------------------------
// Parse typed/free-text answer for a quiz question
// ---------------------------------------------------------------------------

const parseTypedAnswer = async (
    item: QuizItem,
    text: string
): Promise<{ value: unknown; valid: boolean }> => {
    const { question } = item;
    const raw = text.trim();

    if (!raw) return { value: null, valid: false };

    if (question.type === 'number' || question.type === 'height') {
        const n = Number(raw);
        if (Number.isNaN(n)) return { value: null, valid: false };
        if (question.type === 'height') return { value: { value: n, unit: 'cm', heightInCm: n }, valid: true };
        return { value: n, valid: true };
    }

    if (question.type === 'text') {
        return { value: raw, valid: raw.length > 0 };
    }

    if (question.type === 'single' && question.options?.length) {
        // Try AI mapping (includes heuristic matching inside)
        const mapped = await mapAnswerToOption(raw, question.question, question.options);
        if (mapped) return { value: mapped, valid: true };
        return { value: null, valid: false };
    }

    if (question.type === 'multi' && question.options?.length) {
        const mapped = await mapMultiAnswer(raw, question.options);
        if (mapped && mapped.length > 0) return { value: mapped, valid: true };
        return { value: null, valid: false };
    }

    return { value: raw, valid: true };
};

// ---------------------------------------------------------------------------
// Handle questionnaire state
// ---------------------------------------------------------------------------

const handleQuestionnaire = async (options: {
    conversationId: string;
    waPhoneNumber: string;
    userId: string;
    incomingText: string;
    interactiveReplyId?: string;
    context: unknown;
    responses: QuizResponses;
}): Promise<void> => {
    const { conversationId, waPhoneNumber, userId, incomingText, interactiveReplyId, context } = options;
    let responses = { ...options.responses };

    const nextItem = getNextQuestion(responses);

    if (!nextItem) {
        // Questionnaire complete
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: {
                state: 'awaiting_blood_report',
                onboardingResponses: toJson(responses),
                aiJourneyPhase: 'blood_work',
            },
        });
        await sendBloodWorkGuidance(waPhoneNumber, context);
        return;
    }

    const { question } = nextItem;

    // If this is the first message in questionnaire (no text yet), send the first question
    const isFirstQuestion = !incomingText && !interactiveReplyId;

    if (isFirstQuestion) {
        const aiMsg = await generateQuestionnaireMessage({
            section: nextItem.sectionTitle,
            question,
            questionIndex: nextItem.overallIndex,
            totalQuestions: getVisibleQuestions(responses).length,
            userName: null,
            context,
        });
        await sendQuizQuestion(waPhoneNumber, nextItem, aiMsg);
        return;
    }

    // Parse the answer
    let parsedAnswer: unknown = null;
    let isValid = false;

    // 1. Interactive button/list reply
    if (interactiveReplyId && question.options?.length) {
        const interactive = parseInteractiveQuizOption(interactiveReplyId, question.id, question.options);
        if (interactive) {
            parsedAnswer = question.type === 'multi' ? [interactive] : interactive;
            isValid = true;
        }
    }

    // 2. Text / free-form (if not resolved by interactive)
    if (!isValid && incomingText) {
        // Allow skipping optional questions
        if (question.optional && isSkipCommand(incomingText)) {
            // Skip: mark with null and continue
            responses = { ...responses, [question.id]: null };
            await prisma.whatsAppConversation.update({
                where: { id: conversationId },
                data: { onboardingResponses: toJson(responses) },
            });
            const nextNext = getNextQuestion(responses);
            if (!nextNext) {
                await prisma.whatsAppConversation.update({
                    where: { id: conversationId },
                    data: { state: 'awaiting_blood_report', aiJourneyPhase: 'blood_work' },
                });
                await sendBloodWorkGuidance(waPhoneNumber, context);
                return;
            }
            const aiMsg = await generateQuestionnaireMessage({
                section: nextNext.sectionTitle,
                question: nextNext.question,
                questionIndex: nextNext.overallIndex,
                totalQuestions: getVisibleQuestions(responses).length,
                userName: null,
                context,
            });
            await sendQuizQuestion(waPhoneNumber, nextNext, aiMsg);
            return;
        }

        const parsed = await parseTypedAnswer(nextItem, incomingText);
        parsedAnswer = parsed.value;
        isValid = parsed.valid;
    }

    if (!isValid || parsedAnswer === null) {
        // Ask to clarify
        const clarification = question.options?.length
            ? `Hmm, I didn't quite catch that. ${question.type === 'multi' ? 'Reply with the numbers separated by commas (e.g., 1,3).' : 'Please pick one of the options above.'}`
            : 'Could you rephrase that? I want to make sure I capture this correctly.';
        await sendWhatsAppTextMessage(waPhoneNumber, clarification);
        await sendQuizQuestion(waPhoneNumber, nextItem);
        return;
    }

    // Handle currentSupplements "Other" cascade
    if (question.id === 'currentSupplements') {
        const arr = Array.isArray(parsedAnswer) ? parsedAnswer : [];
        if (!arr.includes('Other')) {
            delete responses.currentSupplementsOtherDetails;
        }
    }

    // Save answer
    responses = { ...responses, [question.id]: parsedAnswer };
    await saveQuizAnswer(userId, question.id, parsedAnswer);

    // Sync profile fields from questionnaire answers to User record
    if (question.id === 'name' && typeof parsedAnswer === 'string' && parsedAnswer.trim()) {
        await prisma.user.update({ where: { id: userId }, data: { name: parsedAnswer.trim() } });
    } else if (question.id === 'age' && typeof parsedAnswer === 'number') {
        await prisma.user.update({ where: { id: userId }, data: { age: parsedAnswer } });
    } else if (question.id === 'gender' && typeof parsedAnswer === 'string') {
        await prisma.user.update({ where: { id: userId }, data: { gender: parsedAnswer } });
    } else if (question.id === 'weight' && typeof parsedAnswer === 'number') {
        await prisma.user.update({ where: { id: userId }, data: { weightKg: parsedAnswer } });
    } else if (question.id === 'height') {
        const h = parsedAnswer as { heightInCm?: number };
        if (typeof h?.heightInCm === 'number') {
            await prisma.user.update({ where: { id: userId }, data: { heightCm: h.heightInCm } });
        }
    }

    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: {
            onboardingResponses: toJson(responses),
            onboardingCursor: nextItem.overallIndex + 1,
        },
    });

    // Pregnancy safety check
    if (question.id === 'pregnant' && parsedAnswer === 'Yes') {
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: { state: 'escalated', aiEscalationReason: 'User is pregnant' },
        });
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            "We currently don't support pregnant users. Please consult your OB-GYN for prenatal vitamins tailored to your needs. We'd love to welcome you back after nursing — your personalized plan will be worth the wait."
        );
        return;
    }

    // Medical condition / medication escalation check
    if (question.id === 'medicationForCondition' && parsedAnswer === 'Yes') {
        // They'll provide medication name in the next question — escalate after
    }
    if (question.id === 'medicationDetails' && typeof parsedAnswer === 'string' && parsedAnswer.length > 0) {
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: { aiEscalationReason: `Medication: ${parsedAnswer}` },
        });
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            `Got it — noted that you take ${parsedAnswer}. Our clinical team will check for any interactions before we finalize your plan. They'll review within 2 hours once your plan is ready. You won't be charged unless they approve.`
        );
    }

    // Continue to next question
    const nextItemAfterSave = getNextQuestion(responses);
    if (!nextItemAfterSave) {
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: { state: 'awaiting_blood_report', aiJourneyPhase: 'blood_work' },
        });
        await sendBloodWorkGuidance(waPhoneNumber, context);
        return;
    }

    // Check if we're switching to a new section — add a brief section intro
    const isSectionChange = nextItemAfterSave.sectionId !== nextItem.sectionId;
    let aiMsg: string;

    if (isSectionChange) {
        aiMsg = await generateQuestionnaireMessage({
            section: nextItemAfterSave.sectionTitle,
            question: nextItemAfterSave.question,
            questionIndex: nextItemAfterSave.overallIndex,
            totalQuestions: getVisibleQuestions(responses).length,
            previousAnswer: String(parsedAnswer),
            userName: null,
            context,
        });
    } else {
        aiMsg = await generateQuestionnaireMessage({
            section: nextItemAfterSave.sectionTitle,
            question: nextItemAfterSave.question,
            questionIndex: nextItemAfterSave.overallIndex,
            totalQuestions: getVisibleQuestions(responses).length,
            previousAnswer: String(parsedAnswer),
            userName: null,
            context,
        });
    }

    await sendQuizQuestion(waPhoneNumber, nextItemAfterSave, aiMsg);
};

// ---------------------------------------------------------------------------
// Blood work guidance
// ---------------------------------------------------------------------------

const sendBloodWorkGuidance = async (waPhoneNumber: string, context: unknown) => {
    const reply = await generateSalesReply({
        userMessage: '__blood_work_prompt__',
        conversationState: 'awaiting_blood_report',
        journeyPhase: 'blood_work',
        context,
    });

    const baseMsg = reply.text.includes('blood') || reply.text.includes('test')
        ? reply.text
        : "Questionnaire done — great work.\n\nNow for the blood test. It takes 5 minutes at home and is free for founding cohort members (reimbursed at checkout).\n\nYou have two options:\n1. Upload an existing blood report (within 3 months)\n2. Book a home collection via our lab partner\n\nWhich works better for you?";

    await sendWhatsAppReplyButtons(
        waPhoneNumber,
        baseMsg,
        [
            { id: 'blood:upload', title: 'Upload my report' },
            { id: 'blood:book', title: 'Book home collection' },
        ]
    );
};

// ---------------------------------------------------------------------------
// Handle blood report upload (image / document)
// ---------------------------------------------------------------------------

const handleBloodReportUpload = async (options: {
    conversationId: string;
    waPhoneNumber: string;
    userId: string;
    mediaId: string;
    mediaUrl?: string;
    mediaMimeType?: string;
    context: unknown;
}): Promise<void> => {
    const { conversationId, waPhoneNumber, userId, mediaId, mediaUrl, mediaMimeType } = options;

    // Determine file URL — use provided URL or construct from media ID
    const fileUrl = mediaUrl || `https://graph.facebook.com/${process.env.WHATSAPP_GRAPH_VERSION || 'v17.0'}/${mediaId}`;
    const reportType = mediaMimeType?.includes('pdf') ? 'uploaded_pdf' : 'uploaded_image';

    await prisma.bloodReport.create({
        data: {
            userId,
            reportType: 'uploaded',
            fileUrl,
            status: 'pending',
        },
    });

    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: {
            state: 'completed',
            aiJourneyPhase: 'blood_work',
        },
    });

    await sendWhatsAppTextMessage(
        waPhoneNumber,
        "Report received. Our team will review it within 2-4 hours to check if all required markers are present.\n\nIf anything is missing, we'll let you know and guide you on next steps. You're almost there."
    );
};

// ---------------------------------------------------------------------------
// Handle escalation
// ---------------------------------------------------------------------------

const handleEscalation = async (options: {
    conversationId: string;
    waPhoneNumber: string;
    reason: string;
    userMessage: string;
    context: unknown;
}): Promise<void> => {
    const { conversationId, waPhoneNumber, reason, userMessage } = options;

    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: {
            state: 'escalated',
            aiEscalationReason: reason,
        },
    });

    let reply: string;

    if (reason.toLowerCase().includes('vegan')) {
        reply = "Let me check our vegan supplement options with the team. They'll get back to you within 2 hours with what's available for you.";
    } else if (reason.toLowerCase().includes('pregnan') || reason.toLowerCase().includes('nursing')) {
        reply = "We don't currently support pregnant or nursing users. Please consult your OB-GYN for the right prenatal vitamins. We'd love to welcome you back after nursing.";
    } else if (reason.toLowerCase().includes('emergency')) {
        reply = "Please contact your doctor immediately. This can't wait.";
    } else {
        reply = `That's an important question that needs expert review. Our clinical team will check this and get back to you within 2 hours.\n\nIn the meantime, please don't take any supplements until they've cleared your plan. You won't be charged until they approve everything.`;
    }

    await sendWhatsAppTextMessage(waPhoneNumber, reply);
};

// ---------------------------------------------------------------------------
// Main conversation handler — entry point
// ---------------------------------------------------------------------------

export const handleIncomingWhatsAppMessage = async (
    incoming: IncomingWhatsappMessage
): Promise<void> => {
    const waPhoneNumber = normalizePhoneToE164(incoming.from) || `+${incoming.from.replace(/\D/g, '')}`;
    if (!waPhoneNumber || waPhoneNumber === '+') return;

    const incomingText = extractText(incoming);
    const hasMedia = Boolean(incoming.mediaId || incoming.mediaUrl);
    const hasContent = Boolean(incomingText || incoming.interactiveReplyId || hasMedia);

    if (!hasContent) {
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            'Please send a text message or upload a document/image so we can help you.'
        );
        return;
    }

    // Hard restart
    if (isRestartCommand(incomingText)) {
        await prisma.whatsAppConversation.upsert({
            where: { waPhoneNumber },
            create: {
                waPhoneNumber,
                state: 'sales_chat',
                onboardingCursor: -1,
                onboardingResponses: {},
                context: [],
                lastInboundAt: new Date(),
            },
            update: {
                state: 'sales_chat',
                authIntent: null,
                authPhoneChoice: null,
                draftPhoneNumber: null,
                draftName: null,
                onboardingCursor: -1,
                onboardingResponses: {},
                context: [],
                userId: null,
                lastInboundAt: new Date(),
                aiUserSegment: null,
                aiJourneyPhase: null,
                aiEscalationReason: null,
                aiQuestSection: null,
            },
        });
        await sendWhatsAppTextMessage(waPhoneNumber, "Let's start fresh. What brings you to Uveraa?");
        return;
    }

    const conversation = await getOrCreateConversation(waPhoneNumber);

    await prisma.whatsAppConversation.update({
        where: { id: conversation.id },
        data: { lastInboundAt: new Date() },
    });

    if (incomingText) {
        await appendContext(conversation.id, 'user', incomingText);
    } else if (incoming.interactiveReplyTitle) {
        await appendContext(conversation.id, 'user', incoming.interactiveReplyTitle);
    } else if (hasMedia) {
        await appendContext(conversation.id, 'user', '[uploaded a file]');
    }

    if (isAutomationPausedForConversation(conversation.id)) return;

    // Ensure we have a user record linked
    let userId = conversation.userId;
    if (!userId) {
        const user = await getOrCreateUser(waPhoneNumber);
        userId = user.id;
        await prisma.whatsAppConversation.update({
            where: { id: conversation.id },
            data: { userId },
        });
    }

    const state = (conversation.state || 'sales_chat') as
        | 'sales_chat'
        | 'questionnaire_in_progress'
        | 'awaiting_blood_report'
        | 'escalated'
        | 'completed';

    const quizResponses: QuizResponses =
        conversation.onboardingResponses &&
        typeof conversation.onboardingResponses === 'object' &&
        !Array.isArray(conversation.onboardingResponses)
            ? (conversation.onboardingResponses as QuizResponses)
            : {};

    const context = conversation.context;

    // ------------------------------------------------------------------
    // Handle media upload (blood report) — works in any state
    // ------------------------------------------------------------------
    if (hasMedia && incoming.mediaId) {
        if (state === 'questionnaire_in_progress') {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                "Let's finish the health questions first, then you can upload your blood report. A few more to go."
            );
            // Re-send the current question
            const nextItem = getNextQuestion(quizResponses);
            if (nextItem) await sendQuizQuestion(waPhoneNumber, nextItem);
            return;
        }

        // Accept blood report in awaiting_blood_report or completed states
        await handleBloodReportUpload({
            conversationId: conversation.id,
            waPhoneNumber,
            userId,
            mediaId: incoming.mediaId,
            mediaUrl: incoming.mediaUrl,
            mediaMimeType: incoming.mediaMimeType,
            context,
        });
        await appendContext(conversation.id, 'assistant', 'Report received. Reviewing within 2-4 hours.');
        return;
    }

    // ------------------------------------------------------------------
    // STATE: escalated — automation paused, human team handles
    // ------------------------------------------------------------------
    if (state === 'escalated') {
        await sendWhatsAppTextMessage(
            waPhoneNumber,
            "Our team has your query and will respond within 2 hours. Please hold on."
        );
        return;
    }

    // ------------------------------------------------------------------
    // STATE: questionnaire_in_progress
    // ------------------------------------------------------------------
    if (state === 'questionnaire_in_progress') {
        // Handle blood test interactive buttons during questionnaire (shouldn't happen, but guard)
        if (incoming.interactiveReplyId?.startsWith('blood:')) {
            await handleBloodWorkChoice(
                conversation.id,
                waPhoneNumber,
                incoming.interactiveReplyId,
                context
            );
            return;
        }

        await handleQuestionnaire({
            conversationId: conversation.id,
            waPhoneNumber,
            userId,
            incomingText,
            interactiveReplyId: incoming.interactiveReplyId,
            context,
            responses: quizResponses,
        });
        return;
    }

    // ------------------------------------------------------------------
    // STATE: awaiting_blood_report
    // ------------------------------------------------------------------
    if (state === 'awaiting_blood_report') {
        if (incoming.interactiveReplyId?.startsWith('blood:')) {
            await handleBloodWorkChoice(
                conversation.id,
                waPhoneNumber,
                incoming.interactiveReplyId,
                context
            );
            return;
        }

        // Check what user said — are they choosing blood test option via text?
        const lower = incomingText.toLowerCase();
        if (lower.includes('upload') || lower.includes('report') || lower.includes('have') || lower.includes('send')) {
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                "Please send the blood report as an image (photo/scan) or PDF. Make sure it was done within the last 3 months and covers the standard markers."
            );
            await appendContext(conversation.id, 'assistant', 'Waiting for blood report upload.');
            return;
        }
        if (lower.includes('book') || lower.includes('home') || lower.includes('visit') || lower.includes('collection')) {
            await handleBloodWorkChoice(conversation.id, waPhoneNumber, 'blood:book', context);
            return;
        }

        // AI handles other queries in this state
        const reply = await generateSalesReply({
            userMessage: incomingText,
            userName: conversation.user?.name,
            journeyPhase: 'blood_work',
            conversationState: 'awaiting_blood_report',
            context,
        });
        await sendAgentReply(waPhoneNumber, reply);
        await appendContext(conversation.id, 'assistant', reply.text);
        return;
    }

    // ------------------------------------------------------------------
    // STATE: completed (active user) — AI assistant for ongoing support
    // ------------------------------------------------------------------
    if (state === 'completed') {
        // Quick action buttons from kit flow
        if (incoming.interactiveReplyId === 'kit:day1_confirm') {
            await handleDay1Confirmation(conversation.id, waPhoneNumber, userId, context);
            return;
        }

        const actionResult = await extractAction({
            userMessage: incomingText,
            context,
            conversationState: 'completed',
        });

        if (actionResult.action === 'escalate_medical' || actionResult.action === 'escalate_vegan') {
            await handleEscalation({
                conversationId: conversation.id,
                waPhoneNumber,
                reason: actionResult.escalationReason || actionResult.action,
                userMessage: incomingText,
                context,
            });
            return;
        }

        if (actionResult.action === 'day1_confirm') {
            await handleDay1Confirmation(conversation.id, waPhoneNumber, userId, context);
            return;
        }

        if (actionResult.action === 'pause_subscription' || actionResult.action === 'cancel') {
            const reply = actionResult.action === 'pause_subscription'
                ? "No problem — we can pause your subscription. How long would you like to pause? 1 month, 2 months, or longer? Just let us know the dates."
                : "Got it. Before we process the cancellation, can I understand what's not working? We can often adjust the stack or timeline. But if you're sure, just say 'confirm cancel' and we'll process it.";
            await sendWhatsAppTextMessage(waPhoneNumber, reply);
            await appendContext(conversation.id, 'assistant', reply);
            return;
        }

        const reply = await generateSalesReply({
            userMessage: incomingText,
            userName: conversation.user?.name,
            journeyPhase: 'active',
            conversationState: 'completed',
            context,
        });
        await sendAgentReply(waPhoneNumber, reply);
        await appendContext(conversation.id, 'assistant', reply.text);
        return;
    }

    // ------------------------------------------------------------------
    // STATE: sales_chat (default — AI sales conversation)
    // ------------------------------------------------------------------

    // Detect and update user segment from early messages
    let userSegment = conversation.aiUserSegment || 'unknown';
    if (!conversation.aiUserSegment || conversation.aiUserSegment === 'unknown') {
        const { recentTurns } = buildContext(context);
        if (recentTurns.length >= 1 && recentTurns.length <= 8) {
            const segment = await detectSegment([...recentTurns, { role: 'user', content: incomingText }]);
            if (segment !== 'unknown') {
                userSegment = segment;
                await prisma.whatsAppConversation.update({
                    where: { id: conversation.id },
                    data: { aiUserSegment: segment },
                });
            }
        }
    }

    // Interactive reply handlers in sales_chat
    if (incoming.interactiveReplyId?.startsWith('blood:')) {
        // User is engaging with a blood work prompt from sales chat
        await handleBloodWorkChoice(conversation.id, waPhoneNumber, incoming.interactiveReplyId, context);
        return;
    }

    // Extract intent to decide next action
    const actionResult = await extractAction({
        userMessage: incomingText || incoming.interactiveReplyTitle || '',
        context,
        conversationState: 'sales_chat',
    });

    // Update segment from action extraction if newly detected
    if (actionResult.segment && actionResult.segment !== 'unknown' && !conversation.aiUserSegment) {
        await prisma.whatsAppConversation.update({
            where: { id: conversation.id },
            data: { aiUserSegment: actionResult.segment },
        });
        userSegment = actionResult.segment;
    }

    switch (actionResult.action) {
        case 'escalate_medical':
        case 'escalate_vegan': {
            await handleEscalation({
                conversationId: conversation.id,
                waPhoneNumber,
                reason: actionResult.escalationReason || actionResult.action,
                userMessage: incomingText,
                context,
            });
            return;
        }

        case 'start_questionnaire': {
            await prisma.whatsAppConversation.update({
                where: { id: conversation.id },
                data: {
                    state: 'questionnaire_in_progress',
                    aiJourneyPhase: 'questionnaire',
                    onboardingCursor: 0,
                    onboardingResponses: toJson(quizResponses),
                },
            });

            const welcomeMsg =
                "Perfect. Let's build your personalized plan. It's 8-10 minutes — answer honestly and we'll make this count.\n\nStarting with your basic profile:";
            await sendWhatsAppTextMessage(waPhoneNumber, welcomeMsg);
            await appendContext(conversation.id, 'assistant', welcomeMsg);

            await handleQuestionnaire({
                conversationId: conversation.id,
                waPhoneNumber,
                userId,
                incomingText: '',
                context,
                responses: quizResponses,
            });
            return;
        }

        case 'check_order_status': {
            const order = await prisma.order.findFirst({
                where: { userId },
                orderBy: { createdAt: 'desc' },
                select: { status: true, trackingNumber: true, dispatchedAt: true, deliveryDate: true, uvOrderId: true },
            });
            let statusMsg: string;
            if (!order) {
                statusMsg = "We don't have an active order on record yet. Once your plan is ready and payment is made, we'll send tracking details here.";
            } else if (order.trackingNumber) {
                statusMsg = `Your kit (Order ${order.uvOrderId || ''}) is shipped. Tracking: ${order.trackingNumber}. Estimated delivery: ${order.deliveryDate ? new Date(order.deliveryDate).toLocaleDateString('en-IN') : '5-9 days'}.`;
            } else if (order.dispatchedAt) {
                statusMsg = `Your kit has been dispatched (${new Date(order.dispatchedAt).toLocaleDateString('en-IN')}). Tracking details will follow shortly.`;
            } else {
                statusMsg = `Your order (${order.uvOrderId || ''}) is in ${order.status} status. We'll update you when it ships.`;
            }
            await sendWhatsAppTextMessage(waPhoneNumber, statusMsg);
            await appendContext(conversation.id, 'assistant', statusMsg);
            return;
        }

        case 'day1_confirm': {
            await prisma.whatsAppConversation.update({
                where: { id: conversation.id },
                data: { state: 'completed', aiJourneyPhase: 'active' },
            });
            await handleDay1Confirmation(conversation.id, waPhoneNumber, userId, context);
            return;
        }

        case 'human_agent': {
            await prisma.whatsAppConversation.update({
                where: { id: conversation.id },
                data: { state: 'escalated', aiEscalationReason: 'User requested human agent' },
            });
            await sendWhatsAppTextMessage(
                waPhoneNumber,
                "Connecting you with our team. They'll be with you within 2 hours. If it's urgent, reply with 'urgent' and we'll prioritize."
            );
            return;
        }

        default: {
            // General AI sales conversation
            const reply = await generateSalesReply({
                userMessage: incomingText || incoming.interactiveReplyTitle || 'hello',
                userName: conversation.user?.name,
                userSegment: (userSegment as Parameters<typeof generateSalesReply>[0]['userSegment']) || null,
                journeyPhase: (conversation.aiJourneyPhase as JourneyPhase | null) || 'onboarding',
                conversationState: 'sales_chat',
                context,
            });
            await sendAgentReply(waPhoneNumber, reply);
            await appendContext(conversation.id, 'assistant', reply.text);
        }
    }
};

// ---------------------------------------------------------------------------
// Blood work choice handler
// ---------------------------------------------------------------------------

const handleBloodWorkChoice = async (
    conversationId: string,
    waPhoneNumber: string,
    replyId: string,
    context: unknown
): Promise<void> => {
    if (replyId === 'blood:upload') {
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: { state: 'awaiting_blood_report' },
        });
        const msg = "Please send your blood report as an image (photo/scan) or PDF. Make sure it's from the last 3 months and covers standard markers like Vitamin D, B12, CBC, thyroid, lipids, etc.";
        await sendWhatsAppTextMessage(waPhoneNumber, msg);
        await appendContext(conversationId, 'assistant', msg);
        return;
    }

    if (replyId === 'blood:book') {
        await prisma.whatsAppConversation.update({
            where: { id: conversationId },
            data: { state: 'awaiting_blood_report', aiJourneyPhase: 'blood_work' },
        });
        const msg = "Great. Our lab partner does home collection. They'll come to you — takes about 5 minutes.\n\nWhat's your pincode? We'll confirm availability at your location.";
        await sendWhatsAppTextMessage(waPhoneNumber, msg);
        await appendContext(conversationId, 'assistant', msg);
        return;
    }
};

// ---------------------------------------------------------------------------
// Day 1 confirmation
// ---------------------------------------------------------------------------

const handleDay1Confirmation = async (
    conversationId: string,
    waPhoneNumber: string,
    userId: string,
    context: unknown
): Promise<void> => {
    await prisma.order.updateMany({
        where: { userId, day1ConfirmedAt: null },
        data: { day1ConfirmedAt: new Date(), day1ConfirmedBy: 'whatsapp' },
    }).catch(() => null); // ignore if no order

    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: { state: 'completed', aiJourneyPhase: 'active' },
    });

    const msg = "Day 1 confirmed — you're officially on your Uveraa journey.\n\nTake your morning sachet with breakfast. Energy improvements usually show in 2-3 weeks. If you feel anything unusual, message us immediately.\n\nWe'll check in at Day 7. You've got this.";
    await sendWhatsAppTextMessage(waPhoneNumber, msg);
    await appendContext(conversationId, 'assistant', msg);
};

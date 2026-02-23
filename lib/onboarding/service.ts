import { prisma } from '@/lib/prisma/db';
import { ONBOARDING_QUESTION_MAP, ONBOARDING_QUESTIONS } from '@/lib/data/onboardingQuestions';

export type OnboardingResponseMap = Record<string, string>;

const normalizeForCompare = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const isRecord = (value: unknown): value is Record<string, unknown> => {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
};

export const normalizeStoredOnboardingResponses = (value: unknown): OnboardingResponseMap => {
    if (!isRecord(value)) {
        return {};
    }

    const cleaned: OnboardingResponseMap = {};
    for (const question of ONBOARDING_QUESTIONS) {
        const answer = value[question.id];
        if (typeof answer === 'string' && answer.trim()) {
            cleaned[question.id] = answer.trim();
        }
    }
    return cleaned;
};

export const mapOnboardingAnswer = (
    questionId: string,
    rawAnswer: string
): { valid: true; value: string } | { valid: false; error: string } => {
    const question = ONBOARDING_QUESTION_MAP[questionId];
    if (!question) {
        return { valid: false, error: 'Unknown onboarding question.' };
    }

    const trimmed = rawAnswer.trim();
    if (!trimmed) {
        return { valid: false, error: 'Answer cannot be empty.' };
    }

    if (/^\d+$/.test(trimmed)) {
        const optionIndex = Number(trimmed) - 1;
        if (optionIndex >= 0 && optionIndex < question.options.length) {
            return { valid: true, value: question.options[optionIndex] };
        }
    }

    const exact = question.options.find((option) => option.toLowerCase() === trimmed.toLowerCase());
    if (exact) {
        return { valid: true, value: exact };
    }

    const normalizedInput = normalizeForCompare(trimmed);
    const fuzzy = question.options.find((option) => normalizeForCompare(option) === normalizedInput);
    if (fuzzy) {
        return { valid: true, value: fuzzy };
    }

    return {
        valid: false,
        error: `Please choose one of the listed options for "${question.question}".`,
    };
};

export const validateCompleteOnboardingResponses = (responses: unknown): {
    valid: boolean;
    errors: string[];
    normalizedResponses: OnboardingResponseMap;
} => {
    const normalizedResponses = normalizeStoredOnboardingResponses(responses);
    const errors: string[] = [];

    for (const question of ONBOARDING_QUESTIONS) {
        const answer = normalizedResponses[question.id];
        if (!answer) {
            errors.push(`${question.id} is required.`);
            continue;
        }

        if (!question.options.includes(answer)) {
            errors.push(`${question.id} has an invalid value.`);
        }
    }

    return {
        valid: errors.length === 0,
        errors,
        normalizedResponses,
    };
};

export const getNextOnboardingQuestion = (responses: OnboardingResponseMap) => {
    for (let index = 0; index < ONBOARDING_QUESTIONS.length; index += 1) {
        const question = ONBOARDING_QUESTIONS[index];
        if (!responses[question.id]) {
            return { index, question };
        }
    }
    return null;
};

export const saveOnboardingAnswer = async (
    userId: string,
    questionId: string,
    rawAnswer: string
): Promise<
    | {
        success: true;
        responses: OnboardingResponseMap;
      }
    | {
        success: false;
        error: string;
      }
> => {
    const mappedAnswer = mapOnboardingAnswer(questionId, rawAnswer);
    if (!mappedAnswer.valid) {
        return { success: false, error: mappedAnswer.error };
    }

    const existing = await prisma.questionnaireResponse.findUnique({
        where: { userId },
        select: { responses: true },
    });

    const existingResponses = normalizeStoredOnboardingResponses(existing?.responses);
    const mergedResponses: OnboardingResponseMap = {
        ...existingResponses,
        [questionId]: mappedAnswer.value,
    };

    await prisma.questionnaireResponse.upsert({
        where: { userId },
        create: {
            userId,
            responses: mergedResponses,
        },
        update: {
            responses: mergedResponses,
            completedAt: new Date(),
        },
    });

    if (questionId === 'gender') {
        const normalizedGender = mappedAnswer.value === 'Prefer not to say' ? null : mappedAnswer.value;
        await prisma.user.update({
            where: { id: userId },
            data: { gender: normalizedGender },
        });
    }

    return {
        success: true,
        responses: mergedResponses,
    };
};

export const completeOnboardingWithResponses = async (
    userId: string,
    responses: unknown
): Promise<{ success: true } | { success: false; errors: string[] }> => {
    const validation = validateCompleteOnboardingResponses(responses);
    if (!validation.valid) {
        return {
            success: false,
            errors: validation.errors,
        };
    }

    await prisma.questionnaireResponse.upsert({
        where: { userId },
        create: {
            userId,
            responses: validation.normalizedResponses,
        },
        update: {
            responses: validation.normalizedResponses,
            completedAt: new Date(),
        },
    });

    const userUpdateData: {
        hasCompletedOnboarding: boolean;
        gender?: string | null;
    } = {
        hasCompletedOnboarding: true,
    };

    if (validation.normalizedResponses.gender) {
        userUpdateData.gender =
            validation.normalizedResponses.gender === 'Prefer not to say'
                ? null
                : validation.normalizedResponses.gender;
    }

    await prisma.user.update({
        where: { id: userId },
        data: userUpdateData,
    });

    return { success: true };
};

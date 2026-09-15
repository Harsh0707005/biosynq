import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { createSession } from '@/lib/session';

export type CompletePhoneLoginInput = {
    phoneNumber: string;
    name?: string | null;
    age?: number | string | null;
    gender?: string | null;
    city?: string | null;
    primaryGoal?: string | null;
    goals?: {
        primary_goals: string[];
        secondary_goals?: string[];
    } | null;
    /** Optional Firebase UID — only set when verifying via Firebase SMS. */
    firebaseUid?: string | null;
};

export type CompletePhoneLoginUser = {
    id: string;
    phoneNumber: string;
    name: string;
    age: number | null;
    gender: string | null;
    hasCompletedOnboarding: boolean;
    hasCompletedQuiz: boolean;
    hasCompletedQuizPart1: boolean;
    hasCompletedQuizPart2: boolean;
    phoneVerified: boolean;
};

/**
 * Shared find/create user + questionnaire/goals persist + session cookie payload.
 * Used by Firebase `/api/auth/verify-otp` and WhatsApp `/api/auth/whatsapp-otp/verify`.
 */
export async function completePhoneLogin(input: CompletePhoneLoginInput): Promise<{
    user: CompletePhoneLoginUser;
    token: string;
}> {
    const phoneNumber = input.phoneNumber;
    const firebaseUid =
        typeof input.firebaseUid === 'string' && input.firebaseUid.trim()
            ? input.firebaseUid.trim()
            : null;

    const normalizedName = typeof input.name === 'string' ? input.name.trim() : '';
    const normalizedGender = typeof input.gender === 'string' ? input.gender.trim() : null;
    const normalizedCity = typeof input.city === 'string' ? input.city.trim() : null;
    const goalsPayload =
        input.goals &&
        typeof input.goals === 'object' &&
        Array.isArray(input.goals.primary_goals)
            ? input.goals
            : null;

    const primaryFromGoals =
        goalsPayload &&
        goalsPayload.primary_goals.length > 0 &&
        typeof goalsPayload.primary_goals[0] === 'string'
            ? goalsPayload.primary_goals[0].trim()
            : null;

    const normalizedPrimaryGoalFromString =
        typeof input.primaryGoal === 'string' ? input.primaryGoal.trim() : null;

    const normalizedPrimaryGoal = primaryFromGoals || normalizedPrimaryGoalFromString || null;
    const normalizedAge =
        typeof input.age === 'number'
            ? input.age
            : typeof input.age === 'string' && input.age.trim()
              ? Number.parseInt(input.age.trim(), 10)
              : null;

    let user = await prisma.user.findUnique({
        where: { phoneNumber },
    });

    if (!user) {
        if (!normalizedName) {
            throw Object.assign(new Error('Name is required for new users'), { status: 400 });
        }

        user = await prisma.user.create({
            data: {
                phoneNumber,
                firebaseUid: firebaseUid || undefined,
                whatsappNumber: phoneNumber,
                name: normalizedName,
                age:
                    typeof normalizedAge === 'number' && Number.isFinite(normalizedAge)
                        ? normalizedAge
                        : null,
                gender: normalizedGender,
                hasCompletedOnboarding: false,
            },
        });
    } else {
        const shouldUpdateName = normalizedName && normalizedName !== user.name;
        const shouldUpdateFirebaseUid = Boolean(firebaseUid) && !user.firebaseUid;
        const shouldUpdateAge =
            typeof normalizedAge === 'number' &&
            Number.isFinite(normalizedAge) &&
            user.age !== normalizedAge;
        const shouldUpdateGender =
            normalizedGender !== null && user.gender !== normalizedGender;
        const shouldUpdateWhatsapp = user.whatsappNumber !== phoneNumber;

        if (
            shouldUpdateName ||
            shouldUpdateFirebaseUid ||
            shouldUpdateAge ||
            shouldUpdateGender ||
            shouldUpdateWhatsapp
        ) {
            user = await prisma.user.update({
                where: { id: user.id },
                data: {
                    ...(shouldUpdateFirebaseUid && firebaseUid ? { firebaseUid } : {}),
                    ...(shouldUpdateName ? { name: normalizedName } : {}),
                    ...(shouldUpdateAge ? { age: normalizedAge } : {}),
                    ...(shouldUpdateGender ? { gender: normalizedGender } : {}),
                    ...(shouldUpdateWhatsapp ? { whatsappNumber: phoneNumber } : {}),
                },
            });
        }
    }

    const secondaryGoals =
        goalsPayload && Array.isArray(goalsPayload.secondary_goals)
            ? goalsPayload.secondary_goals.filter((g): g is string => typeof g === 'string')
            : [];

    const shouldPersistQuestionnaire =
        normalizedCity ||
        normalizedPrimaryGoal ||
        (goalsPayload && goalsPayload.primary_goals.length > 0);

    if (shouldPersistQuestionnaire) {
        const existing = await prisma.questionnaireResponse.findUnique({
            where: { userId: user.id },
            select: { responses: true },
        });

        const existingResponses =
            existing?.responses && typeof existing.responses === 'object'
                ? (existing.responses as Record<string, unknown>)
                : {};

        const mergedResponses: Record<string, unknown> = {
            ...existingResponses,
            ...(normalizedCity ? { city: normalizedCity } : {}),
            ...(normalizedPrimaryGoal ? { primaryGoal: normalizedPrimaryGoal } : {}),
            ...(goalsPayload && goalsPayload.primary_goals.length > 0
                ? {
                      goals: {
                          primary_goals: goalsPayload.primary_goals.filter(
                              (g): g is string => typeof g === 'string',
                          ),
                          secondary_goals: secondaryGoals,
                      },
                  }
                : {}),
        };

        await prisma.questionnaireResponse.upsert({
            where: { userId: user.id },
            create: {
                userId: user.id,
                responses: mergedResponses as Prisma.InputJsonValue,
            },
            update: {
                responses: mergedResponses as Prisma.InputJsonValue,
                completedAt: new Date(),
            },
        });
    }

    if (goalsPayload && goalsPayload.primary_goals.length > 0) {
        const goalsAnswer = {
            primary_goals: goalsPayload.primary_goals.filter(
                (g): g is string => typeof g === 'string',
            ),
            secondary_goals: secondaryGoals,
        };

        const existingGoalRow = await prisma.quizResponse.findFirst({
            where: {
                userId: user.id,
                section: 'lifestyle',
                questionId: 'goals',
            },
        });

        if (existingGoalRow) {
            await prisma.quizResponse.update({
                where: { id: existingGoalRow.id },
                data: { answer: goalsAnswer as Prisma.InputJsonValue },
            });
        } else {
            await prisma.quizResponse.create({
                data: {
                    userId: user.id,
                    section: 'lifestyle',
                    questionId: 'goals',
                    answer: goalsAnswer as Prisma.InputJsonValue,
                },
            });
        }
    }

    const { token } = await createSession(user.id);

    return {
        user: {
            id: user.id,
            phoneNumber: user.phoneNumber,
            name: user.name,
            age: user.age,
            gender: user.gender,
            hasCompletedOnboarding: user.hasCompletedOnboarding,
            hasCompletedQuiz: user.hasCompletedQuiz,
            hasCompletedQuizPart1: user.hasCompletedQuizPart1,
            hasCompletedQuizPart2: user.hasCompletedQuizPart2,
            // Session after OTP = verified (Firebase SMS or WhatsApp).
            phoneVerified: true,
        },
        token,
    };
}

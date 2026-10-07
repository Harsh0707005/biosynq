import { purgeInapplicableAnswers } from '@/lib/quiz/purgeInapplicableAnswers';
import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

export async function POST(request: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { name, age, gender, city, goals } = await request.json();

        const normalizedName = typeof name === 'string' ? name.trim() : '';
        const normalizedGender = typeof gender === 'string' ? gender.trim() : null;
        const normalizedCity = typeof city === 'string' ? city.trim() : null;
        const normalizedAge =
            typeof age === 'number'
                ? age
                : typeof age === 'string' && age.trim()
                    ? Number.parseInt(age.trim(), 10)
                    : null;

        const goalsPayload =
            goals &&
            typeof goals === 'object' &&
            Array.isArray((goals as any).primary_goals)
                ? (goals as { primary_goals: string[]; secondary_goals?: string[] })
                : null;

        if (!normalizedName) {
            return NextResponse.json({ error: 'Name is required' }, { status: 400 });
        }

        // Update user profile fields
        await prisma.user.update({
            where: { id: session.userId },
            data: {
                name: normalizedName,
                ...(typeof normalizedAge === 'number' && Number.isFinite(normalizedAge) ? { age: normalizedAge } : {}),
                ...(normalizedGender ? { gender: normalizedGender } : {}),
                hasCompletedOnboarding: true,
            },
        });

        if (normalizedGender) await purgeInapplicableAnswers(session.userId, normalizedGender);

        // Persist city + goals to QuestionnaireResponse (same shape as verify-otp)
        const primaryGoal = goalsPayload?.primary_goals?.[0] ?? null;
        const secondaryGoals =
            goalsPayload?.secondary_goals?.filter((g): g is string => typeof g === 'string') ?? [];

        if (normalizedCity || (goalsPayload && goalsPayload.primary_goals.length > 0)) {
            const existing = await prisma.questionnaireResponse.findUnique({
                where: { userId: session.userId },
                select: { responses: true },
            });

            const existingResponses =
                existing?.responses && typeof existing.responses === 'object'
                    ? (existing.responses as Record<string, unknown>)
                    : {};

            const mergedResponses: Record<string, unknown> = {
                ...existingResponses,
                ...(normalizedCity ? { city: normalizedCity } : {}),
                ...(primaryGoal ? { primaryGoal } : {}),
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
                where: { userId: session.userId },
                create: {
                    userId: session.userId,
                    responses: mergedResponses as Prisma.InputJsonValue,
                },
                update: {
                    responses: mergedResponses as Prisma.InputJsonValue,
                    completedAt: new Date(),
                },
            });
        }

        // Mirror goals into QuizResponse so quiz submit + plan generation see them
        if (goalsPayload && goalsPayload.primary_goals.length > 0) {
            const goalsAnswer = {
                primary_goals: goalsPayload.primary_goals.filter(
                    (g): g is string => typeof g === 'string',
                ),
                secondary_goals: secondaryGoals,
            };

            const existingGoalRow = await prisma.quizResponse.findFirst({
                where: { userId: session.userId, questionId: 'goals' },
            });

            if (existingGoalRow) {
                await prisma.quizResponse.update({
                    where: { id: existingGoalRow.id },
                    data: { answer: goalsAnswer as Prisma.InputJsonValue },
                });
            } else {
                await prisma.quizResponse.create({
                    data: {
                        userId: session.userId,
                        section: 'lifestyle',
                        questionId: 'goals',
                        answer: goalsAnswer as Prisma.InputJsonValue,
                    },
                });
            }
        }

        // Save city as a quiz response so it's available alongside other answers
        if (normalizedCity) {
            const existingCityRow = await prisma.quizResponse.findFirst({
                where: { userId: session.userId, questionId: 'city' },
            });

            if (existingCityRow) {
                await prisma.quizResponse.update({
                    where: { id: existingCityRow.id },
                    data: { answer: normalizedCity },
                });
            } else {
                await prisma.quizResponse.create({
                    data: {
                        userId: session.userId,
                        section: 'lifestyle',
                        questionId: 'city',
                        answer: normalizedCity,
                    },
                });
            }
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Error saving WhatsApp onboarding:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

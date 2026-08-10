import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { createSession } from '@/lib/session';

export async function POST(request: NextRequest) {
    try {
        const {
            firebaseUid,
            phoneNumber,
            name,
            age,
            gender,
            city,
            primaryGoal,
            goals,
        } = await request.json();

        if (!phoneNumber) {
            return NextResponse.json(
                { error: 'Phone number is required' },
                { status: 400 }
            );
        }

        const normalizedName = typeof name === 'string' ? name.trim() : '';
        const normalizedGender = typeof gender === 'string' ? gender.trim() : null;
        const normalizedCity = typeof city === 'string' ? city.trim() : null;
        const goalsPayload =
            goals &&
            typeof goals === 'object' &&
            goals !== null &&
            Array.isArray((goals as { primary_goals?: unknown }).primary_goals)
                ? (goals as {
                      primary_goals: string[];
                      secondary_goals?: string[];
                  })
                : null;

        const primaryFromGoals =
            goalsPayload &&
            goalsPayload.primary_goals.length > 0 &&
            typeof goalsPayload.primary_goals[0] === 'string'
                ? goalsPayload.primary_goals[0].trim()
                : null;

        const normalizedPrimaryGoalFromString =
            typeof primaryGoal === 'string' ? primaryGoal.trim() : null;

        const normalizedPrimaryGoal =
            primaryFromGoals || normalizedPrimaryGoalFromString || null;
        const normalizedAge =
            typeof age === 'number'
                ? age
                : typeof age === 'string' && age.trim()
                    ? Number.parseInt(age.trim(), 10)
                    : null;

        // Find or create user
        let user = await prisma.user.findUnique({
            where: { phoneNumber },
        });

        if (!user) {
            // Create new user - name is required
            if (!normalizedName) {
                return NextResponse.json(
                    { error: 'Name is required for new users' },
                    { status: 400 }
                );
            }

            user = await prisma.user.create({
                data: {
                    phoneNumber,
                    firebaseUid,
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
            const shouldUpdateName =
                normalizedName && normalizedName !== user.name;
            const shouldUpdateFirebaseUid = !user.firebaseUid;
            const shouldUpdateAge =
                typeof normalizedAge === 'number' &&
                Number.isFinite(normalizedAge) &&
                user.age !== normalizedAge;
            const shouldUpdateGender =
                normalizedGender !== null && user.gender !== normalizedGender;

            if (shouldUpdateName || shouldUpdateFirebaseUid || shouldUpdateAge || shouldUpdateGender) {
                user = await prisma.user.update({
                    where: { id: user.id },
                    data: { 
                        firebaseUid: user.firebaseUid || firebaseUid,
                        ...(shouldUpdateName ? { name: normalizedName } : {}),
                        ...(shouldUpdateAge ? { age: normalizedAge } : {}),
                        ...(shouldUpdateGender ? { gender: normalizedGender } : {}),
                    },
                });
            } else if (!user.firebaseUid) {
                // Update Firebase UID if missing
                user = await prisma.user.update({
                    where: { id: user.id },
                    data: { firebaseUid },
                });
            }
        }

        const secondaryGoals =
            goalsPayload && Array.isArray(goalsPayload.secondary_goals)
                ? goalsPayload.secondary_goals.filter(
                      (g): g is string => typeof g === 'string',
                  )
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

        // Mirror goals into QuizResponse so dashboard, plan generation, and quiz submit
        // see `goals` the same way as answers saved via /api/quiz/save (goals screen is skipped post-OTP).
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

        // Create session
        const { session, token } = await createSession(user.id);

        // Set session cookie
        const response = NextResponse.json({
            success: true,
            user: {
                id: user.id,
                phoneNumber: user.phoneNumber,
                name: user.name,
                age: user.age,
                gender: user.gender,
                hasCompletedOnboarding: user.hasCompletedOnboarding,
                hasCompletedQuiz: user.hasCompletedQuiz,
                phoneVerified: Boolean(user.firebaseUid),
            },
        });

        response.cookies.set('session_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 30, // 30 days
            path: '/',
        });

        return response;
    } catch (error: any) {
        console.error('Error in verify-otp:', error);
        return NextResponse.json(
            { error: error.message || 'Internal server error' },
            { status: 500 }
        );
    }
}

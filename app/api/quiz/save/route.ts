import { purgeInapplicableAnswers } from '@/lib/quiz/purgeInapplicableAnswers';
import { isQuestionForGender } from '@/lib/quiz/questionAudience';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { logAppError } from '@/lib/logging/appErrorLog';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { waistCmFromAnswer } from '@/lib/quiz/measurements';

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { section, questionId, answer } = await req.json();

        if (!section || !questionId || answer === undefined) {
            return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
        }

        // An answer to a question meant for the other gender is not saved. The page does not show
        // these, so one arriving means stale state in someone's browser.
        if (section === 'lifestyle') {
            const owner = await prisma.user.findUnique({ where: { id: session.userId }, select: { gender: true } });
            const effectiveGender = questionId === 'gender' ? answer : owner?.gender;
            if (questionId !== 'gender' && !isQuestionForGender(questionId, effectiveGender)) {
                return NextResponse.json({ success: true, ignored: true });
            }
        }

        // Save or update the response
        // The answer field is JSON type, which supports:
        // - Strings (single select, text)
        // - Numbers (age, weight)
        // - Arrays (multi-select)
        // - Objects (height: {value, unit, heightInCm}, waist_cm: {value, unit, waistInCm}, goals: {primary_goals: [], secondary_goals: []})
        // Gender-specific questions (like hormonal balance) are only saved when visible/answered
        // due to frontend conditional filtering
        
        // Snapshot before this save lands, to detect "this is the user's first ever answer"
        // for the WhatsApp journey's questionnaire_started tracking (spec Part 2, R-B trigger).
        const hadAnyPriorResponse = (await prisma.quizResponse.count({ where: { userId: session.userId } })) > 0;

        // We check if a response exists for this user, section, and question
        // Since we don't have a unique constraint on (userId, questionId), we find first
        const existingResponse = await prisma.quizResponse.findFirst({
            where: {
                userId: session.userId,
                questionId: questionId,
                section: section,
            },
        });

        if (existingResponse) {
            await prisma.quizResponse.update({
                where: { id: existingResponse.id },
                data: { answer },
            });
        } else {
            await prisma.quizResponse.create({
                data: {
                    userId: session.userId,
                    section,
                    questionId,
                    answer,
                },
            });
        }

        // Also update user profile fields if applicable
        if (section === 'lifestyle') {
            const updateData: any = {};
            if (questionId === 'name') updateData.name = answer;
            if (questionId === 'age') updateData.age = parseInt(answer);
            if (questionId === 'gender') {
                updateData.gender = answer;
                await purgeInapplicableAnswers(session.userId, answer);
                // When gender changes, we should clean up gender-specific responses that are no longer relevant
                // This ensures data consistency, but we'll keep the old responses in DB for audit purposes
                // The frontend filtering will handle showing/hiding questions correctly
            }
            if (questionId === 'whatsapp') updateData.whatsappNumber = answer;
            if (questionId === 'height') {
                // Height is stored as an object: { value, unit, heightInCm }
                if (typeof answer === 'object' && answer !== null && answer.heightInCm) {
                    updateData.heightCm = parseFloat(answer.heightInCm);
                } else if (typeof answer === 'number') {
                    // Fallback for legacy format
                    updateData.heightCm = answer;
                }
            }
            if (questionId === 'weight') {
                updateData.weightKg = typeof answer === 'number' ? answer : parseFloat(answer);
            }
            if (questionId === 'waist_cm') {
                const waistCm = waistCmFromAnswer(answer);
                if (waistCm != null) {
                    updateData.waistCm = waistCm;
                }
            }

            if (Object.keys(updateData).length > 0) {
                await prisma.user.update({
                    where: { id: session.userId },
                    data: updateData,
                });
            }
        }

        if (!hadAnyPriorResponse) {
            try {
                const user = await prisma.user.findUnique({
                    where: { id: session.userId },
                    select: { phoneNumber: true },
                });
                if (user?.phoneNumber) {
                    const { id: conversationId } = await getOrCreateConversationByPhone(user.phoneNumber);
                    if (!(await hasAutomationEventFired(conversationId, 'questionnaire_started'))) {
                        await recordAutomationEvent(conversationId, 'questionnaire_started');
                    }
                }
            } catch (err) {
                logAppError('whatsapp.journey.questionnaire_started', err, { userId: session.userId });
            }
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Error saving quiz response:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

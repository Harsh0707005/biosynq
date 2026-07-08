import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { calculateAllScores } from '@/lib/scoring/calculateScores';
import { detectDeficiencies } from '@/lib/deficiency/detectDeficiencies';
import { generateNutrientPlan } from '@/lib/nutrients/generatePlan';
import { normalizeWaistInResponses } from '@/lib/quiz/measurements';
import { logAppError } from '@/lib/logging/appErrorLog';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { hasAutomationEventFired, recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';
import { sendT3 } from '@/lib/whatsapp/journey/phase1Messages';

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // 1. Fetch all quiz responses for the user
        const quizResponses = await prisma.quizResponse.findMany({
            where: { userId: session.userId },
        });

        // Convert to simple key-value object for helper functions
        const formattedResponses: Record<string, any> = {};
        quizResponses.forEach((r: { questionId: string | number; answer: any; }) => {
            formattedResponses[r.questionId] = r.answer;
        });
        const normalizedResponses = normalizeWaistInResponses(formattedResponses);

        // 2. Fetch user for gender/goal info if not in responses (though they should be)
        const user = await prisma.user.findUnique({
            where: { id: session.userId },
        });

        if (!user) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        // Ensure we have gender and goal
        // If not in responses, try user profile or fallbacks
        const gender = (normalizedResponses['gender'] as string) || (user as any).gender || 'Other';
        
        // Handle goals - can be new format { primary_goals: [], secondary_goals: [] } or old format string
        let goal = 'Overall Wellness';
        if (normalizedResponses['goals'] && typeof normalizedResponses['goals'] === 'object') {
            const goalsData = normalizedResponses['goals'] as { primary_goals?: string[]; secondary_goals?: string[] };
            if (goalsData.primary_goals && goalsData.primary_goals.length > 0) {
                goal = goalsData.primary_goals[0]; // Use first primary goal
            }
        } else if (normalizedResponses['primary_goal']) {
            goal = normalizedResponses['primary_goal'] as string;
        }

        // Add missing critical info to responses object for calculation
        normalizedResponses['gender'] = gender;
        normalizedResponses['primary_goal'] = goal;

        // 3. Calculate Scores
        const scores = calculateAllScores(normalizedResponses);

        // 4. Detect Deficiencies
        const deficiencies = detectDeficiencies(normalizedResponses, scores);

        // 5. Generate Nutrient Plan
        const nutrientPlan = generateNutrientPlan(deficiencies, goal, gender);

        // 6. Create Health Report
        const report = await prisma.healthReport.create({
            data: {
                userId: session.userId,
                reportType: 'preliminary',
                energyScore: scores.energyScore,
                sleepScore: scores.sleepScore,
                stressScore: scores.stressScore,
                gutScore: scores.gutScore,
                skinHairScore: scores.skinHairScore,
                hormonalScore: scores.hormonalScore,
                overallScore: scores.overallScore,
                deficiencies: deficiencies as any, // Cast to any for JSON
                nutrientPlan: nutrientPlan as any, // Cast to any for JSON
            },
        });

        // 7. Update User status
        await prisma.user.update({
            where: { id: session.userId },
            data: { hasCompletedQuiz: true },
        });

        // 8. WhatsApp journey: questionnaire submitted -> fire T3, advance to Phase 2,
        // cancel pending R-B nudges (the Phase-1 tick checks for this event before nudging).
        try {
            const { id: conversationId, waPhoneNumber } = await getOrCreateConversationByPhone(user.phoneNumber);
            if (!(await hasAutomationEventFired(conversationId, 'questionnaire_submitted'))) {
                await recordAutomationEvent(conversationId, 'questionnaire_submitted');
                await prisma.whatsAppConversation.update({
                    where: { id: conversationId },
                    data: { phase: 2, phaseEnteredAt: new Date() },
                });
                await sendT3(conversationId, waPhoneNumber, user.name);
            }
        } catch (err) {
            logAppError('whatsapp.journey.questionnaire_submitted', err, { userId: session.userId });
        }

        return NextResponse.json({ success: true, reportId: report.id });
    } catch (error) {
        console.error('Error submitting quiz:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

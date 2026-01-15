import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { calculateAllScores } from '@/lib/scoring/calculateScores';
import { detectDeficiencies } from '@/lib/deficiency/detectDeficiencies';
import { generateNutrientPlan } from '@/lib/nutrients/generatePlan';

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

        // 2. Fetch user for gender/goal info if not in responses (though they should be)
        const user = await prisma.user.findUnique({
            where: { id: session.userId },
        });

        if (!user) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        // Ensure we have gender and goal
        // If not in responses, try user profile or fallbacks
        const gender = (formattedResponses['gender'] as string) || (user as any).gender || 'Other';
        
        // Handle goals - can be new format { primary_goals: [], secondary_goals: [] } or old format string
        let goal = 'Overall Wellness';
        if (formattedResponses['goals'] && typeof formattedResponses['goals'] === 'object') {
            const goalsData = formattedResponses['goals'] as { primary_goals?: string[]; secondary_goals?: string[] };
            if (goalsData.primary_goals && goalsData.primary_goals.length > 0) {
                goal = goalsData.primary_goals[0]; // Use first primary goal
            }
        } else if (formattedResponses['primary_goal']) {
            goal = formattedResponses['primary_goal'] as string;
        }

        // Add missing critical info to responses object for calculation
        formattedResponses['gender'] = gender;
        formattedResponses['primary_goal'] = goal;

        // 3. Calculate Scores
        const scores = calculateAllScores(formattedResponses);

        // 4. Detect Deficiencies
        const deficiencies = detectDeficiencies(formattedResponses, scores);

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

        return NextResponse.json({ success: true, reportId: report.id });
    } catch (error) {
        console.error('Error submitting quiz:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

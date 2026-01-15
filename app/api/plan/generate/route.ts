import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { evaluatePlan, BloodMarkers } from '@/lib/plan-generation/evaluatePlan';
import { generateNutrientPlan } from '@/lib/nutrients/generatePlan';

/**
 * Generate Final Plan
 * This endpoint evaluates all user data and generates the final nutrient plan
 * Can be triggered manually or automatically when blood report is completed
 */
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // 1. Fetch all user data
        const user = await prisma.user.findUnique({
            where: { id: session.userId },
            include: {
                quizResponses: {
                    where: { section: 'lifestyle' },
                },
                secondaryQuizResponses: true,
                bloodReports: {
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                },
            },
        });

        if (!user) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        // 2. Format quiz responses
        const quizResponses: Record<string, any> = {};
        user.quizResponses.forEach((r: any) => {
            quizResponses[r.questionId] = r.answer;
        });

        // 3. Format secondary responses
        const secondaryResponses: Record<string, any> = {};
        user.secondaryQuizResponses.forEach((r: any) => {
            if (!secondaryResponses[r.category]) {
                secondaryResponses[r.category] = {};
            }
            secondaryResponses[r.category][r.questionId] = r.answer;
        });

        // 4. Extract blood markers if available
        let bloodMarkers: BloodMarkers | undefined;
        const latestBloodReport = user.bloodReports[0];
        if (latestBloodReport?.results && typeof latestBloodReport.results === 'object') {
            const results = latestBloodReport.results as any;
            bloodMarkers = {
                vitaminD: results.vitaminD,
                b12: results.b12,
                ferritin: results.ferritin,
                hba1c: results.hba1c,
                fastingGlucose: results.fastingGlucose,
                totalCholesterol: results.totalCholesterol,
                ldl: results.ldl,
                hdl: results.hdl,
                tsh: results.tsh,
                t3: results.t3,
                t4: results.t4,
            };
        }

        // 5. Evaluate plan
        const evaluation = evaluatePlan(quizResponses as any, secondaryResponses, bloodMarkers);

        // 6. Generate nutrient plan (using existing function)
        const nutrientPlan = generateNutrientPlan(quizResponses as any, secondaryResponses);

        // 7. Create or update final health report
        const existingReport = await prisma.healthReport.findFirst({
            where: {
                userId: session.userId,
                reportType: 'final',
            },
        });

        const reportData = {
            userId: session.userId,
            reportType: 'final',
            nutrientPlan: nutrientPlan,
            deficiencies: evaluation.recommendedNutrients.map(n => ({
                name: n.name,
                severity: n.priority,
                reason: n.reason,
            })),
            // Store evaluation metadata
            metadata: {
                requiresReview: evaluation.requiresNutritionistReview,
                reviewReason: evaluation.reviewReason,
                safetyFlags: evaluation.safetyFlags,
            },
        };

        if (existingReport) {
            await prisma.healthReport.update({
                where: { id: existingReport.id },
                data: reportData,
            });
        } else {
            await prisma.healthReport.create({
                data: reportData,
            });
        }

        return NextResponse.json({
            success: true,
            requiresReview: evaluation.requiresNutritionistReview,
            reviewReason: evaluation.reviewReason,
            nutrientPlan,
        });

    } catch (error) {
        console.error('Plan Generation Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}


import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { BloodMarkers } from '@/lib/plan-generation/evaluatePlan';
import { generateNutrientPlan } from '@/lib/nutrients/generatePlan';
import { runFinalPlanEngine } from '@/lib/plan-generation/llmFinalPlan';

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

        // 5. Evaluate plan using LLM engine with rule-based fallback
        const evaluation = await runFinalPlanEngine(
            quizResponses as any,
            secondaryResponses,
            bloodMarkers
        );

        // 6. Generate high-level nutrient plan cards based on recommended nutrients
        const deficienciesForPlan = evaluation.recommendedNutrients.map(n => ({
            name: n.name,
            severity: n.priority === 'high' ? 'high' : n.priority === 'medium' ? 'moderate' : 'low',
            description: n.reason,
        }));

        let primaryGoal = 'Overall Wellness';
        const goalsData = quizResponses['goals'] as { primary_goals?: string[] } | undefined;
        if (goalsData && Array.isArray(goalsData.primary_goals) && goalsData.primary_goals.length > 0) {
            primaryGoal = goalsData.primary_goals[0];
        } else if (typeof quizResponses['primary_goal'] === 'string') {
            primaryGoal = quizResponses['primary_goal'] as string;
        }

        const gender = (quizResponses['gender'] as string) || 'Other';

        const nutrientPlan = generateNutrientPlan(deficienciesForPlan as any, primaryGoal, gender);

        // 7. Create or update final health report
        const existingReport = await prisma.healthReport.findFirst({
            where: {
                userId: session.userId,
                reportType: 'final',
            },
        });

        const reportData: any = {
            userId: session.userId,
            reportType: 'final',
            nutrientPlan: nutrientPlan,
            deficiencies: deficienciesForPlan,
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

        // 8. Create new IPD version for STACK_GENERATED / final state
        const existingIpds = await prisma.iPD.findMany({
            where: { userId: session.userId },
            orderBy: { version: 'desc' },
            take: 1,
        });
        const nextVersion = existingIpds[0]?.version
            ? existingIpds[0].version + 1
            : 1;

        await prisma.iPD.create({
            data: {
                userId: session.userId,
                version: nextVersion,
                state: 'STACK_GENERATED',
                reportType: 'final',
                questionnaire: quizResponses as Prisma.InputJsonValue,
                secondaryQuestionnaire: secondaryResponses as Prisma.InputJsonValue,
                ...(latestBloodReport?.results != null
                    ? {
                          labs: latestBloodReport.results as Prisma.InputJsonValue,
                      }
                    : {}),
                ...(evaluation.domainScores
                    ? {
                          bodyScores: {
                              ...evaluation.domainScores,
                              overallScore: evaluation.overallScore ?? null,
                          } as Prisma.InputJsonValue,
                      }
                    : {}),
                clinicalEvaluation: {
                    recommendedNutrients: evaluation.recommendedNutrients,
                    contraindications: evaluation.contraindications,
                    requiresNutritionistReview:
                        evaluation.requiresNutritionistReview,
                    reviewReason: evaluation.reviewReason,
                    safetyFlags: evaluation.safetyFlags,
                } as unknown as Prisma.InputJsonValue,
                nutrientPlan: nutrientPlan as unknown as Prisma.InputJsonValue,
                rulebookVersions: {
                    bodyScoreEngine:
                        process.env.BODY_SCORE_ENGINE_VERSION ?? '1.0',
                    questionnaireScoringMap:
                        process.env.QUESTIONNAIRE_SCORING_VERSION ?? '2.0',
                    clinicalRulebook:
                        process.env.CLINICAL_RULEBOOK_VERSION ?? '1.1',
                    labRulebook:
                        process.env.LAB_RULEBOOK_VERSION ?? '1.0',
                    pricingRulebook:
                        process.env.PRICING_RULEBOOK_VERSION ?? '10.0',
                    dietaryRulebook:
                        process.env.DIETARY_RULEBOOK_VERSION ?? '1.0',
                    reportingGovernance:
                        process.env.REPORTING_GOVERNANCE_VERSION ?? '1.0',
                } as Prisma.InputJsonValue,
            },
        });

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


/**
 * Auto-Generation Pipeline
 *
 * Orchestrates the full IPD pipeline for a user:
 *   1. Final Plan (LLM) — quiz + blood → recommended nutrients
 *   2. Stack & Pricing (LLM) — nutrients → SKUs + pricing
 *   3. IPD Generation (LLM) — 17-section clinical document
 *
 * Called automatically when all user data is ready (quiz complete + blood report analyzed).
 * Runs entirely server-side — no HTTP auth required.
 */

import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { runFinalPlanEngine } from '@/lib/plan-generation/llmFinalPlan';
import { runStackAndPricingEngine } from '@/lib/stack-generation/llmStackAndPricing';
import { generateIPD } from '@/lib/ipd/generateIPD';
import { calculateDynamicPricing, type DynamicStackItem } from '@/lib/pricing/dynamicPricing';
import { generateNutrientPlan } from '@/lib/nutrients/generatePlan';
import type { BloodMarkers } from '@/lib/plan-generation/evaluatePlan';

export interface PipelineResult {
    success: boolean;
    stage: 'plan' | 'stack' | 'ipd' | 'done';
    error?: string;
    ipdId?: string;
    ipdState?: string;
}

/**
 * Check if a user is ready for auto-generation:
 * - Must have completed quiz (UserAssessment exists)
 * - Must have a completed/analyzed blood report
 * - Must NOT already have an IPD in STACK_GENERATED or later state
 */
export async function checkReadiness(userId: string): Promise<{
    ready: boolean;
    reason?: string;
    assessmentId?: string;
    bloodReportId?: string;
}> {
    const assessment = await prisma.userAssessment.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
    });
    if (!assessment) return { ready: false, reason: 'No assessment found' };

    const bloodReport = await prisma.bloodReport.findFirst({
        where: { userId, status: { in: ['completed', 'analyzed'] } },
        orderBy: { createdAt: 'desc' },
    });
    if (!bloodReport) return { ready: false, reason: 'No completed blood report' };

    // Check if there's already a generated IPD (avoid re-running)
    const existingIPD = await prisma.iPD.findFirst({
        where: {
            userId,
            state: { in: ['STACK_GENERATED', 'IPD_GENERATED', 'DOCTOR_APPROVED', 'ACTIVE_CYCLE'] },
        },
        orderBy: { version: 'desc' },
    });
    if (existingIPD) return { ready: false, reason: `IPD already exists in state ${existingIPD.state}` };

    return { ready: true, assessmentId: assessment.id, bloodReportId: bloodReport.id };
}

/**
 * Run the full auto-generation pipeline for a user.
 * This is fire-and-forget safe — logs errors, never throws.
 */
export async function runAutoGeneratePipeline(userId: string): Promise<PipelineResult> {
    const tag = `[AutoPipeline user=${userId.slice(-8)}]`;

    try {
        // ── Fetch all data ──────────────────────────────────────────────
        const user = await prisma.user.findUnique({
            where: { id: userId },
            include: {
                quizResponses: { where: { section: 'lifestyle' } },
                secondaryQuizResponses: true,
                bloodReports: {
                    where: { status: { in: ['completed', 'analyzed'] } },
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                },
            },
        });
        if (!user) return { success: false, stage: 'plan', error: 'User not found' };

        const assessment = await prisma.userAssessment.findFirst({
            where: { userId },
            orderBy: { createdAt: 'desc' },
        });
        if (!assessment) return { success: false, stage: 'plan', error: 'No assessment' };

        const bloodReport = user.bloodReports[0] ?? null;

        console.log(tag, 'Starting pipeline. Blood report:', bloodReport?.id ?? 'none');

        // ── STEP 1: Final Plan Generation (LLM) ────────────────────────
        console.log(tag, 'Step 1: Final plan generation...');

        const quizResponses: Record<string, unknown> = {};
        user.quizResponses.forEach(r => {
            quizResponses[r.questionId] = r.answer;
        });

        const secondaryResponses: Record<string, Record<string, unknown>> = {};
        user.secondaryQuizResponses.forEach(r => {
            if (!secondaryResponses[r.category]) secondaryResponses[r.category] = {};
            secondaryResponses[r.category][r.questionId] = r.answer;
        });

        let bloodMarkers: BloodMarkers | undefined;
        if (bloodReport?.results && typeof bloodReport.results === 'object') {
            const r = bloodReport.results as Record<string, unknown>;
            bloodMarkers = {
                vitaminD: r.vitaminD as number | undefined,
                b12: r.b12 as number | undefined,
                ferritin: r.ferritin as number | undefined,
                hba1c: r.hba1c as number | undefined,
                fastingGlucose: r.fastingGlucose as number | undefined,
                totalCholesterol: r.totalCholesterol as number | undefined,
                ldl: r.ldl as number | undefined,
                hdl: r.hdl as number | undefined,
                tsh: r.tsh as number | undefined,
                t3: r.t3 as number | undefined,
                t4: r.t4 as number | undefined,
            };
        }

        const evaluation = await runFinalPlanEngine(
            quizResponses as any,
            secondaryResponses,
            bloodMarkers,
        );

        // Build nutrient plan cards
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

        const gender = (quizResponses['gender'] as string) || user.gender || 'Other';
        const nutrientPlan = generateNutrientPlan(deficienciesForPlan as any, primaryGoal, gender);

        // Get existing IPD for version tracking
        const existingIpds = await prisma.iPD.findMany({
            where: { userId },
            orderBy: { version: 'desc' },
            take: 1,
        });
        const nextVersion = (existingIpds[0]?.version ?? 0) + 1;

        // Create STACK_GENERATED IPD
        const labs = bloodReport?.results ?? null;

        const ipdRecord = await prisma.iPD.create({
            data: {
                userId,
                version: nextVersion,
                state: 'STACK_GENERATED',
                reportType: labs ? 'final' : 'preliminary',
                questionnaire: quizResponses as Prisma.InputJsonValue,
                secondaryQuestionnaire: secondaryResponses as Prisma.InputJsonValue,
                ...(labs != null ? { labs: labs as Prisma.InputJsonValue } : {}),
                ...(evaluation.domainScores ? {
                    bodyScores: {
                        ...evaluation.domainScores,
                        overallScore: evaluation.overallScore ?? assessment.bodyScore ?? null,
                    } as Prisma.InputJsonValue,
                } : {
                    bodyScores: {
                        overallScore: assessment.bodyScore ?? null,
                        ...(assessment.domainScores as Record<string, unknown> ?? {}),
                    } as Prisma.InputJsonValue,
                }),
                clinicalEvaluation: {
                    recommendedNutrients: evaluation.recommendedNutrients,
                    contraindications: evaluation.contraindications,
                    requiresNutritionistReview: evaluation.requiresNutritionistReview,
                    reviewReason: evaluation.reviewReason,
                    safetyFlags: evaluation.safetyFlags,
                } as unknown as Prisma.InputJsonValue,
                nutrientPlan: nutrientPlan as unknown as Prisma.InputJsonValue,
                rulebookVersions: {
                    bodyScoreEngine: process.env.BODY_SCORE_ENGINE_VERSION ?? '1.0',
                    questionnaireScoringMap: process.env.QUESTIONNAIRE_SCORING_VERSION ?? '2.0',
                    clinicalRulebook: process.env.CLINICAL_RULEBOOK_VERSION ?? '1.1',
                    labRulebook: process.env.LAB_RULEBOOK_VERSION ?? '1.0',
                    pricingRulebook: process.env.PRICING_RULEBOOK_VERSION ?? '11.0',
                    dietaryRulebook: process.env.DIETARY_RULEBOOK_VERSION ?? '1.0',
                    reportingGovernance: process.env.REPORTING_GOVERNANCE_VERSION ?? '1.0',
                } as Prisma.InputJsonValue,
            },
        });

        console.log(tag, 'Step 1 done. IPD created:', ipdRecord.id, 'v' + nextVersion);

        // ── STEP 2: Stack & Pricing Generation (LLM) ───────────────────
        console.log(tag, 'Step 2: Stack & pricing generation...');

        const stackResult = await runStackAndPricingEngine({
            questionnaire: quizResponses as any,
            secondaryQuestionnaire: secondaryResponses,
            labs: labs as Record<string, unknown> | null,
            bodyScores: (ipdRecord.bodyScores ?? {}) as Record<string, unknown>,
        });

        let updatedClinical = (ipdRecord.clinicalEvaluation ?? {}) as Record<string, unknown>;
        let pricing: Record<string, unknown> | null = null;

        if (stackResult) {
            updatedClinical = {
                ...updatedClinical,
                stack: stackResult.stack,
            };

            // Calculate pricing with v11 dynamic engine
            const allSkus = [
                ...(stackResult.stack.mandatory || []),
                ...(stackResult.stack.optional || []),
            ] as DynamicStackItem[];

            if (allSkus.length > 0) {
                pricing = calculateDynamicPricing(allSkus) as unknown as Record<string, unknown>;
            }

            const updatedNutrientPlan = {
                ...(ipdRecord.nutrientPlan as Record<string, unknown> ?? {}),
                dietGuidance: stackResult.diet,
            };

            await prisma.iPD.update({
                where: { id: ipdRecord.id },
                data: {
                    clinicalEvaluation: JSON.parse(JSON.stringify(updatedClinical)) as Prisma.InputJsonValue,
                    ...(pricing ? { pricing: JSON.parse(JSON.stringify(pricing)) as Prisma.InputJsonValue } : {}),
                    nutrientPlan: JSON.parse(JSON.stringify(updatedNutrientPlan)) as Prisma.InputJsonValue,
                },
            });

            console.log(tag, 'Step 2 done. Stack:', stackResult.stack.mandatory.length, 'mandatory,', stackResult.stack.optional.length, 'optional. MRP:', pricing ? (pricing as any).finalMRP : 'N/A');
        } else {
            console.warn(tag, 'Step 2: Stack generation returned null (OpenAI unavailable). Continuing with IPD generation.');
        }

        // ── STEP 3: Full IPD Document Generation (LLM — 3 batches) ─────
        console.log(tag, 'Step 3: IPD document generation (3 parallel batches)...');

        const severityIndices = (assessment.severityIndices ?? {}) as Record<string, number>;
        const domainScores = (assessment.domainScores ?? evaluation.domainScores ?? {}) as Record<string, number>;
        const bodyScore = assessment.bodyScore ?? evaluation.overallScore ?? 0;
        const deficiencies = (assessment.deficiencies ?? []) as Array<{ name: string; severity: string; description: string }>;
        const planCategories = (assessment.planCategories ?? []) as string[];
        const preliminaryLlmPack = (assessment.preliminaryLlmPack ?? null) as Record<string, unknown> | null;
        const stack = (updatedClinical.stack ?? null) as { mandatory: unknown[]; optional: unknown[] } | null;
        const dietGuidance = ((ipdRecord.nutrientPlan as Record<string, unknown> | null)?.dietGuidance ?? null) as Record<string, unknown> | null;
        const recommendedNutrients = (updatedClinical.recommendedNutrients ?? []) as Array<{ name: string; priority: string; reason: string; dosage?: string }>;

        const ipdResult = await generateIPD({
            patientId: userId,
            patientName: user.name || 'User',
            patientAge: user.age,
            patientGender: user.gender,
            questionnaire: quizResponses as Record<string, any>,
            labs: labs as Record<string, any> | null,
            severityIndices,
            domainScores,
            bodyScore,
            deficiencies,
            planCategories,
            preliminaryLlmPack: preliminaryLlmPack as Record<string, any> | null,
            stack,
            pricing,
            dietGuidance: dietGuidance as Record<string, any> | null,
            clinicalEvaluation: updatedClinical as Record<string, any>,
            safetyFlags: (updatedClinical.safetyFlags ?? null) as Record<string, any> | null,
            recommendedNutrients,
        });

        if (!ipdResult) {
            console.error(tag, 'Step 3 FAILED: IPD generation returned null');
            // IPD remains STACK_GENERATED — doctor can still review, admin can regenerate
            await prisma.iPDChangeLog.create({
                data: {
                    ipdId: ipdRecord.id,
                    actor: 'system',
                    action: 'regenerate',
                    summary: 'Auto-pipeline: Plan + Stack generated, but IPD document generation failed. Manual regeneration needed.',
                    diff: { stage: 'ipd', error: 'generateIPD returned null' },
                },
            });
            return { success: true, stage: 'stack', ipdId: ipdRecord.id, ipdState: 'STACK_GENERATED' };
        }

        // ── Persist final IPD ──────────────────────────────────────────
        const finalClinical: Prisma.InputJsonValue = JSON.parse(JSON.stringify({
            ...updatedClinical,
            ipdSections: ipdResult.sections,
            ipdMetadata: ipdResult.metadata,
            deficiencies,
            planCategories,
            preliminaryLlmPack,
            severityIndices,
            domainScores,
            bodyScore,
        }));

        await prisma.iPD.update({
            where: { id: ipdRecord.id },
            data: {
                state: 'STACK_GENERATED', // Stays here for doctor review
                clinicalEvaluation: finalClinical,
                bodyScores: JSON.parse(JSON.stringify({
                    overallScore: bodyScore,
                    severityIndices,
                    ...domainScores,
                })) as Prisma.InputJsonValue,
                ...(labs != null ? { labs: JSON.parse(JSON.stringify(labs)) as Prisma.InputJsonValue } : {}),
            },
        });

        // ── Audit log ───────────────────────────────────────────────────
        await prisma.iPDChangeLog.create({
            data: {
                ipdId: ipdRecord.id,
                actor: 'system',
                action: 'regenerate',
                summary: `Auto-pipeline complete: ${ipdResult.sections.length} sections, ${stackResult ? stackResult.stack.mandatory.length + stackResult.stack.optional.length : 0} SKUs`,
                diff: JSON.parse(JSON.stringify({
                    sectionCount: ipdResult.sections.length,
                    activeModes: ipdResult.metadata.activeModes,
                    finalMRP: pricing ? (pricing as any).finalMRP : null,
                    bodyScore,
                    deficienciesCount: deficiencies.length,
                    hasLabs: labs != null,
                })) as Prisma.InputJsonValue,
            },
        });

        console.log(tag, 'Pipeline COMPLETE.', ipdResult.sections.length, 'sections. IPD:', ipdRecord.id);

        return {
            success: true,
            stage: 'done',
            ipdId: ipdRecord.id,
            ipdState: 'STACK_GENERATED',
        };

    } catch (error) {
        console.error(tag, 'Pipeline FAILED:', error);
        return { success: false, stage: 'plan', error: String(error) };
    }
}

/**
 * Auto-Generation Pipeline
 *
 * Orchestrates the full IPD pipeline for a user:
 *   1. Final Plan (LLM) — quiz + blood (optional) → recommended nutrients
 *   2. Stack & Pricing (LLM) — nutrients → SKUs + pricing (via OpenAI file IDs)
 *   3. IPD Generation (LLM) — 17-section clinical document
 *
 * Triggered automatically as soon as questionnaire is complete (no blood report required).
 * Blood markers are included when available, skipped for preliminary generation.
 * Runs entirely server-side — no HTTP auth required.
 */

import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { runFinalPlanEngine } from '@/lib/plan-generation/llmFinalPlan';
import { runStackAndPricingEngine } from '@/lib/stack-generation/llmStackAndPricing';
import { generateIPD } from '@/lib/ipd/generateIPD';
import { initialClinicalEvaluationWithAdminGate } from '@/lib/ipd/adminApproval';
import { captureIpdGenerationFileRefs } from '@/lib/ipd/generationFileRefs';
import { generationFileRefsCreatePayload } from '@/lib/ipd/generationFileRefsDb';
import { generateNutrientPlan } from '@/lib/nutrients/generatePlan';
import type { BloodMarkers } from '@/lib/plan-generation/evaluatePlan';
import { enrichQuestionnaireSnapshot } from '@/lib/quiz/questionnaireProfile';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import {
    getBloodReportContextForUser,
    prepareBloodReportForIpdGeneration,
} from '@/lib/blood-report/bloodReportContext';
import { resolveStackPricingFromExcel } from '@/lib/pricing/resolveStackPricing';
import { enrichStack } from '@/lib/stack-generation/enrichStackSkuServer';
import { notifyAdminsNewIpd } from '@/lib/whatsapp/journey/adminMessages';
import { loadPendingRecalibrationForPipeline, withRecalibration } from '@/lib/recalibration/service';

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
 * - Must NOT already have an IPD in STACK_GENERATED or later state
 *
 * Blood report is NOT required — pipeline generates preliminary IPD immediately
 * after questionnaire completion and upgrades to final when labs arrive.
 */
export async function checkReadiness(userId: string): Promise<{
    ready: boolean;
    reason?: string;
    assessmentId?: string;
}> {
    const assessment = await prisma.userAssessment.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
    });
    if (!assessment) return { ready: false, reason: 'No assessment found' };

    // Check if there's already a generated IPD (avoid re-running)
    const existingIPD = await prisma.iPD.findFirst({
        where: {
            userId,
            state: { in: ['STACK_GENERATED', 'IPD_GENERATED', 'DOCTOR_APPROVED', 'ADMIN_APPROVED', 'ACTIVE_CYCLE'] },
        },
        orderBy: { version: 'desc' },
    });
    if (existingIPD) return { ready: false, reason: `IPD already exists in state ${existingIPD.state}` };

    return { ready: true, assessmentId: assessment.id };
}

/**
 * Run the full auto-generation pipeline for a user.
 * This is fire-and-forget safe — logs errors, never throws.
 */
export async function runAutoGeneratePipeline(userId: string, signal?: AbortSignal): Promise<PipelineResult> {
    const tag = `[AutoPipeline user=${userId.slice(-8)}]`;

    try {
        // ── Fetch all data ──────────────────────────────────────────────
        const user = await prisma.user.findUnique({
            where: { id: userId },
            include: {
                quizResponses: { where: { section: 'lifestyle' } },
                questionnaireResponse: true,
                secondaryQuizResponses: true,
                bloodReports: {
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
        const bloodCtx = await getBloodReportContextForUser(userId);

        console.log(
            tag,
            'Starting pipeline. Mode:',
            bloodCtx.hasBloodData ? `final (blood: ${bloodCtx.reportId})` : 'preliminary (no labs)',
        );

        // ── STEP 1: Final Plan Generation (LLM) ────────────────────────
        console.log(tag, 'Step 1: Final plan generation...');

        const quizResponsesRaw: Record<string, unknown> = {};
        user.quizResponses.forEach(r => {
            quizResponsesRaw[r.questionId] = r.answer;
        });

        const secondaryResponses: Record<string, Record<string, unknown>> = {};
        user.secondaryQuizResponses.forEach(r => {
            if (!secondaryResponses[r.category]) secondaryResponses[r.category] = {};
            secondaryResponses[r.category][r.questionId] = r.answer;
        });

        const severityIndicesEarly = (assessment.severityIndices ?? {}) as Record<string, number>;
        // A submitted monthly recalibration makes this a plan for the next kit: the onboarding answers
        // stay as the baseline and what changed over the month is laid on top of them.
        const pendingRecalibration = await loadPendingRecalibrationForPipeline(userId);
        const enrichedQuestionnaire = enrichQuestionnaireSnapshot(quizResponsesRaw, {
            secondaryQuestionnaire: secondaryResponses,
            severityIndices: severityIndicesEarly,
            questionnaireResponse: user.questionnaireResponse?.responses,
        });
        const quizResponses = (pendingRecalibration
            ? withRecalibration(enrichedQuestionnaire as Record<string, unknown>, pendingRecalibration)
            : enrichedQuestionnaire) as typeof enrichedQuestionnaire;

        let bloodMarkers: BloodMarkers | undefined;
        // Every report a person has, merged: bloodCtx.labs already combines them, newest reading wins.
        const mergedLabs = bloodCtx.labs ?? (bloodReport?.results as Record<string, unknown> | null | undefined) ?? null;
        if (mergedLabs && typeof mergedLabs === 'object') {
            const r = mergedLabs as Record<string, unknown>;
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
            signal,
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
        const labs = bloodCtx.labs ?? (bloodReport?.results ?? null);
        const bloodReportText = bloodCtx.bloodReportText;

        const ipdRecord = await prisma.iPD.create({
            data: {
                userId,
                version: nextVersion,
                cycleNumber: pendingRecalibration?.cycleNumber ?? 1,
                state: 'STACK_GENERATED',
                reportType: bloodCtx.hasBloodData ? 'final' : 'preliminary',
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
                clinicalEvaluation: initialClinicalEvaluationWithAdminGate({
                    recommendedNutrients: evaluation.recommendedNutrients,
                    contraindications: evaluation.contraindications,
                    requiresNutritionistReview:
                        evaluation.requiresNutritionistReview ||
                        (pendingRecalibration?.flags.some((f) => f.severity !== 'info') ?? false),
                    reviewReason: [
                        evaluation.reviewReason,
                        ...(pendingRecalibration?.flags.filter((f) => f.severity !== 'info').map((f) => f.message) ?? []),
                    ]
                        .filter(Boolean)
                        .join(' · ') || undefined,
                    safetyFlags: evaluation.safetyFlags,
                    ...(pendingRecalibration
                        ? {
                              cycleNumber: pendingRecalibration.cycleNumber,
                              recalibrationFlags: pendingRecalibration.flags,
                          }
                        : {}),
                }) as unknown as Prisma.InputJsonValue,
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
        await ensureSkuMasterLoaded();

        const stackResult = await runStackAndPricingEngine({
            questionnaire: quizResponses as any,
            secondaryQuestionnaire: secondaryResponses,
            labs: labs as Record<string, unknown> | null,
            bodyScores: (ipdRecord.bodyScores ?? {}) as Record<string, unknown>,
            signal,
        });

        if (!stackResult) {
            console.error(tag, 'Step 2 FAILED: Stack & pricing generation returned null — aborting and cleaning up partial IPD');
            await prisma.iPD.delete({ where: { id: ipdRecord.id } });
            return {
                success: false,
                stage: 'stack',
                error: 'Stack & pricing generation failed — check OpenAI API key and that all required file IDs (CLINICAL_RULEBOOK, SKU_MASTER_LIST, PRICING_RULEBOOK, etc.) are uploaded in the admin panel.',
            };
        }

        let updatedClinical = (ipdRecord.clinicalEvaluation ?? {}) as Record<string, unknown>;
        updatedClinical = { ...updatedClinical, stack: enrichStack(stackResult.stack) };

        let pricing: Record<string, unknown> | null = null;
        if (stackResult.pricing) {
            pricing = {
                ...stackResult.pricing,
                finalMRP: stackResult.pricing.price,
            };
        }

        if (!pricing) {
            console.error(tag, 'Step 2 FAILED: Stack engine returned no pricing — aborting and cleaning up partial IPD');
            await prisma.iPD.delete({ where: { id: ipdRecord.id } });
            return {
                success: false,
                stage: 'stack',
                error: 'Stack engine returned no pricing object. Check the PRICING_RULEBOOK file in OpenAI.',
            };
        }

        pricing = await resolveStackPricingFromExcel(stackResult.stack, pricing);

        const updatedNutrientPlan = {
            ...(ipdRecord.nutrientPlan as Record<string, unknown> ?? {}),
            dietGuidance: stackResult.diet,
        };

        await prisma.iPD.update({
            where: { id: ipdRecord.id },
            data: {
                clinicalEvaluation: JSON.parse(JSON.stringify(updatedClinical)) as Prisma.InputJsonValue,
                pricing: JSON.parse(JSON.stringify(pricing)) as Prisma.InputJsonValue,
                nutrientPlan: JSON.parse(JSON.stringify(updatedNutrientPlan)) as Prisma.InputJsonValue,
            },
        });

        console.log(tag, 'Step 2 done. Stack:', stackResult.stack.mandatory.length, 'mandatory,', stackResult.stack.optional.length, 'optional. MRP:', (pricing as any).finalMRP ?? 'N/A');

        // ── STEP 3: Full IPD Document Generation (LLM — 3 batches) ─────
        console.log(tag, 'Step 3: IPD document generation (3 parallel batches)...');

        // Pre-flight: validate all critical data is present before calling LLM
        const preflightMissing: string[] = [];
        const stackForCheck = updatedClinical.stack as { mandatory: unknown[] } | null;
        if (!stackForCheck?.mandatory?.length) preflightMissing.push('supplement stack (mandatory SKUs)');
        if (!pricing) preflightMissing.push('pricing');
        if (!quizResponses || Object.keys(quizResponses).length === 0) preflightMissing.push('questionnaire responses');

        if (preflightMissing.length > 0) {
            console.error(tag, `Pre-flight FAILED — missing: ${preflightMissing.join(', ')} — aborting and cleaning up`);
            await prisma.iPD.delete({ where: { id: ipdRecord.id } });
            return {
                success: false,
                stage: 'ipd',
                error: `Cannot generate IPD — missing critical data: ${preflightMissing.join(', ')}`,
            };
        }

        // The stack and price exist, so this recalibration has its plan; a failure before this point
        // deletes the half-built record and leaves the recalibration free to be retried.
        if (pendingRecalibration) {
            await prisma.recalibration.update({
                where: { id: pendingRecalibration.id },
                data: { ipdId: ipdRecord.id },
            });
        }

        const severityIndices = (assessment.severityIndices ?? {}) as Record<string, number>;
        const domainScores = (assessment.domainScores ?? evaluation.domainScores ?? {}) as Record<string, number>;
        const bodyScore = assessment.bodyScore ?? evaluation.overallScore ?? 0;
        const deficiencies = (assessment.deficiencies ?? []) as Array<{ name: string; severity: string; description: string }>;
        const planCategories = (assessment.planCategories ?? []) as string[];
        const preliminaryLlmPack = (assessment.preliminaryLlmPack ?? null) as Record<string, unknown> | null;
        const stack = (updatedClinical.stack ?? null) as { mandatory: unknown[]; optional: unknown[] } | null;
        const dietGuidance = ((ipdRecord.nutrientPlan as Record<string, unknown> | null)?.dietGuidance ?? null) as Record<string, unknown> | null;
        const recommendedNutrients = (updatedClinical.recommendedNutrients ?? []) as Array<{ name: string; priority: string; reason: string; dosage?: string }>;

        const bloodForIpd = await prepareBloodReportForIpdGeneration(userId);
        const ipdLabs = (bloodForIpd.labs ?? labs) as Record<string, any> | null;
        const ipdBloodReportText = bloodForIpd.bloodReportText ?? bloodReportText;

        const ipdResult = await generateIPD({
            patientId: userId,
            patientName: user.name || 'User',
            patientAge: user.age,
            patientGender: user.gender,
            questionnaire: quizResponses as Record<string, any>,
            labs: ipdLabs,
            bloodReportText: ipdBloodReportText,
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
            signal,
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
        const finalClinical: Prisma.InputJsonValue = JSON.parse(JSON.stringify(
            initialClinicalEvaluationWithAdminGate({
                ...updatedClinical,
                ipdSections: ipdResult.sections,
                ipdMetadata: ipdResult.metadata,
                deficiencies,
                planCategories,
                preliminaryLlmPack,
                severityIndices,
                domainScores,
                bodyScore,
            }),
        ));

        const generationFileRefs = await captureIpdGenerationFileRefs({
            provider: 'openai',
            stackRegenerated: true,
        });
        const generationFileRefsPayload = await generationFileRefsCreatePayload(generationFileRefs);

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
                ...generationFileRefsPayload,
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
                    ...(Object.keys(generationFileRefsPayload).length > 0 ? { generationFileRefs } : {}),
                })) as Prisma.InputJsonValue,
            },
        });

        console.log(tag, 'Pipeline COMPLETE.', ipdResult.sections.length, 'sections. IPD:', ipdRecord.id);

        // Notify configured admins (WhatsApp + email) — never block pipeline success
        void notifyAdminsNewIpd(ipdRecord.id, user.name || 'Unknown patient');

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

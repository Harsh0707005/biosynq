import { prisma } from '@/lib/prisma/db';
import { generateIPD } from '@/lib/ipd/generateIPD';
import { generateIPDClaude } from '@/lib/ipd/generateIPDClaude';
import { runStackAndPricingEngine, type StackAndPricingResult } from '@/lib/stack-generation/llmStackAndPricing';
import { buildFallbackStackFromNutrients } from '@/lib/stack-generation/fallbackStack';
import { calculateDynamicPricing, type DynamicStackItem } from '@/lib/pricing/dynamicPricing';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { resolveStackPricingFromExcel } from '@/lib/pricing/resolveStackPricing';
import { enrichStack } from '@/lib/stack-generation/enrichStackSkuServer';
import { Prisma } from '@prisma/client';
import { resetAdminApprovalFields } from '@/lib/ipd/adminApproval';
import { captureIpdGenerationFileRefs } from '@/lib/ipd/generationFileRefs';
import { generationFileRefsCreatePayload } from '@/lib/ipd/generationFileRefsDb';
import { enrichQuestionnaireSnapshot } from '@/lib/quiz/questionnaireProfile';
import { domainScoresFromBodyScoresJson } from '@/lib/funnel/domainScoresFromBodyScores';
import { runFinalPlanEngine } from '@/lib/plan-generation/llmFinalPlan';
import type { BloodMarkers } from '@/lib/plan-generation/evaluatePlan';
import type { QuizResponses } from '@/lib/types/quiz';
import {
    getBloodReportContextForUser,
    prepareBloodReportForIpdGeneration,
} from '@/lib/blood-report/bloodReportContext';
import { parseBloodReportToLabs } from '@/lib/blood-report/parseBloodReportToLabs';
import { loadRecalibrationForIpd, withRecalibration } from '@/lib/recalibration/service';

type NutrientRec = { name: string; priority: string; reason: string; dosage?: string };

function nutrientsFromDeficiencies(
    deficiencies: Array<{ name: string; severity: string; description: string }>,
): NutrientRec[] {
    return deficiencies.map((d) => {
        const sev = (d.severity ?? '').toLowerCase();
        const priority =
            sev === 'high' || sev === 'critical'
                ? 'high'
                : sev === 'moderate' || sev === 'medium'
                  ? 'medium'
                  : 'low';
        return {
            name: d.name,
            priority,
            reason: d.description || `Address ${d.name}`,
        };
    });
}

function resolveDomainScores(
    assessmentDomains: Record<string, number>,
    bodyScores: Record<string, unknown>,
): Record<string, number> {
    const out: Record<string, number> = {};
    if (Object.keys(assessmentDomains).length > 0) {
        Object.assign(out, assessmentDomains);
    }
    const fromBody = domainScoresFromBodyScoresJson(bodyScores);
    const labelToKey: Record<string, string> = {
        Energy: 'energy',
        Sleep: 'sleep',
        Stress: 'stress',
        Gut: 'gut',
        'Skin & Hair': 'skin_hair',
        Hormonal: 'hormonal',
    };
    for (const [label, score] of Object.entries(fromBody)) {
        const key = labelToKey[label] ?? label.toLowerCase().replace(/\s+/g, '_');
        if (out[key] == null) out[key] = score;
    }
    const domainKeys = [
        'energy', 'sleep', 'stress', 'gut', 'skinHair', 'skin_hair', 'hormonal',
        'metabolic', 'inflammation', 'nutrientResilience', 'immunity',
        'energyScore', 'sleepScore', 'stressScore', 'gutScore', 'skinHairScore', 'hormonalScore',
    ];
    for (const k of domainKeys) {
        if (typeof bodyScores[k] === 'number' && out[k] == null) {
            out[k] = bodyScores[k] as number;
        }
    }
    return out;
}

function bloodMarkersFromLabs(labs: Record<string, unknown> | null): BloodMarkers | undefined {
    if (!labs || typeof labs !== 'object') return undefined;
    return {
        vitaminD: labs.vitaminD as number | undefined,
        b12: labs.b12 as number | undefined,
        ferritin: labs.ferritin as number | undefined,
        hba1c: labs.hba1c as number | undefined,
        fastingGlucose: labs.fastingGlucose as number | undefined,
        totalCholesterol: labs.totalCholesterol as number | undefined,
        ldl: labs.ldl as number | undefined,
        hdl: labs.hdl as number | undefined,
        tsh: labs.tsh as number | undefined,
        t3: labs.t3 as number | undefined,
        t4: labs.t4 as number | undefined,
    };
}

async function resolveStackForAdmin(options: {
    questionnaire: QuizResponses;
    secondaryQuestionnaire: Record<string, unknown>;
    labs: Record<string, unknown> | null;
    bodyScores: Record<string, unknown>;
    nutrientCandidates: NutrientRec[];
    deficiencyNutrients: NutrientRec[];
    signal?: AbortSignal;
}): Promise<StackAndPricingResult | null> {
    let stackResult = await runStackAndPricingEngine({
        questionnaire: options.questionnaire,
        secondaryQuestionnaire: options.secondaryQuestionnaire as Record<string, any>,
        labs: options.labs,
        bodyScores: options.bodyScores,
        signal: options.signal,
    });

    if (stackResult?.stack?.mandatory?.length) {
        return stackResult;
    }

    if (stackResult && !stackResult.stack.mandatory.length) {
        console.warn('[IPD AdminRegenerate] Stack engine returned no mandatory SKUs — trying nutrient fallback');
    }

    const seen = new Set<string>();
    const sources = [options.nutrientCandidates, options.deficiencyNutrients];
    for (const nutrients of sources) {
        const deduped = nutrients.filter((n) => {
            const key = n.name.toLowerCase();
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
        if (!deduped.length) continue;
        const fallback = buildFallbackStackFromNutrients(deduped);
        if (fallback?.stack.mandatory?.length) {
            console.log(
                '[IPD AdminRegenerate] Built fallback stack from nutrients:',
                deduped.length,
                'candidates →',
                fallback.stack.mandatory.length,
                'mandatory SKUs',
            );
            return fallback;
        }
    }

    return null;
}

export interface AdminRegenerateResult {
    success: boolean;
    error?: string;
    ipdId?: string;
    version?: number;
    sectionCount?: number;
    activeModes?: string[];
    escalationMode?: boolean;
    finalMRP?: number | null;
    dataUsed?: {
        bodyScore: number;
        deficienciesCount: number;
        domainScoresCount: number;
        severityIndicesCount: number;
        hasLabs: boolean;
        hasPreliminaryPack: boolean;
    };
}

export async function runAdminIPDRegenerate(ipdId: string, provider: 'openai' | 'claude' = 'openai', signal?: AbortSignal): Promise<AdminRegenerateResult> {
    const ipd = await prisma.iPD.findUnique({
        where: { id: ipdId },
        include: {
            user: {
                select: {
                    id: true,
                    name: true,
                    age: true,
                    gender: true,
                    quizResponses: { where: { section: 'lifestyle' } },
                    questionnaireResponse: { select: { responses: true } },
                    secondaryQuizResponses: true,
                },
            },
        },
    });
    if (!ipd) return { success: false, error: 'IPD not found' };

    await ensureSkuMasterLoaded();

    const assessment = await prisma.userAssessment.findFirst({
        where: { userId: ipd.userId },
        orderBy: { createdAt: 'desc' },
    });

    const bloodCtx = await getBloodReportContextForUser(ipd.userId, { ensureExtract: false });
    const bloodReport = bloodCtx.reportId
        ? await prisma.bloodReport.findUnique({ where: { id: bloodCtx.reportId } })
        : null;

    const bodyScores = (ipd.bodyScores ?? {}) as Record<string, unknown>;
    let clinicalEval = (ipd.clinicalEvaluation ?? {}) as Record<string, unknown>;
    const labs = (bloodCtx.labs ?? ipd.labs ?? null) as Record<string, unknown> | null;

    const quizResponsesRaw: Record<string, unknown> = {};
    for (const r of ipd.user.quizResponses) {
        quizResponsesRaw[r.questionId] = r.answer;
    }
    const secondaryResponses: Record<string, Record<string, unknown>> = {};
    for (const r of ipd.user.secondaryQuizResponses) {
        if (!secondaryResponses[r.category]) secondaryResponses[r.category] = {};
        secondaryResponses[r.category][r.questionId] = r.answer;
    }

    const assessmentSeverity = (assessment?.severityIndices ?? {}) as Record<string, number>;
    const ipdSeverity = (bodyScores.severityIndices ?? {}) as Record<string, number>;
    let severityIndices = Object.keys(assessmentSeverity).length > 0 ? assessmentSeverity : ipdSeverity;

    const assessmentDomains = (assessment?.domainScores ?? {}) as Record<string, number>;
    let domainScores = resolveDomainScores(assessmentDomains, bodyScores);

    let bodyScore = (assessment?.bodyScore ?? bodyScores.overallScore ?? bodyScores.bodyScore ?? 0) as number;

    const deficiencies = (
        assessment?.deficiencies ??
        clinicalEval.deficiencies ??
        []
    ) as Array<{ name: string; severity: string; description: string }>;

    const planCategories = (assessment?.planCategories ?? []) as string[];
    const preliminaryLlmPack = (assessment?.preliminaryLlmPack ?? null) as Record<string, unknown> | null;
    let stack = (clinicalEval.stack ?? null) as { mandatory: unknown[]; optional: unknown[] } | null;
    let recommendedNutrients = (clinicalEval.recommendedNutrients ?? []) as NutrientRec[];
    let dietGuidance = ((ipd.nutrientPlan as Record<string, unknown> | null)?.dietGuidance ?? null) as Record<string, unknown> | null;
    let pricing = (ipd.pricing ?? null) as Record<string, unknown> | null;

    const baseQuestionnaire = enrichQuestionnaireSnapshot(
        (Object.keys(quizResponsesRaw).length > 0
            ? quizResponsesRaw
            : (ipd.questionnaire ?? assessment?.answersJson ?? {})) as Record<string, unknown>,
        {
            secondaryQuestionnaire:
                Object.keys(secondaryResponses).length > 0
                    ? secondaryResponses
                    : (ipd.secondaryQuestionnaire ?? {}),
            severityIndices,
            questionnaireResponse: ipd.user.questionnaireResponse?.responses,
        },
    ) as QuizResponses;

    // A later month's plan is rebuilt from the same recalibration it began with.
    const recalibration = ipd.cycleNumber > 1 ? await loadRecalibrationForIpd(ipd.id) : null;
    const questionnaire = (recalibration
        ? withRecalibration(baseQuestionnaire as Record<string, unknown>, recalibration)
        : baseQuestionnaire) as QuizResponses;

    const secondaryQuestionnaire =
        Object.keys(secondaryResponses).length > 0
            ? secondaryResponses
            : ((ipd.secondaryQuestionnaire ?? {}) as Record<string, unknown>);

    const stackMandatoryCount = (stack?.mandatory?.length ?? 0);
    const stackRegenerated = !stack || stackMandatoryCount === 0;
    if (stackRegenerated) {
        console.log(`[IPD AdminRegenerate] Stack missing from IPD — running plan + stack pipeline (OpenAI; IPD provider=${provider})...`);

        if (recommendedNutrients.length === 0) {
            console.log('[IPD AdminRegenerate] No recommendedNutrients on IPD — running final plan engine (same as auto pipeline)...');
            const plan = await runFinalPlanEngine(
                questionnaire,
                secondaryQuestionnaire as Record<string, any>,
                bloodMarkersFromLabs(labs),
                signal,
            );
            recommendedNutrients = plan.recommendedNutrients;
            clinicalEval = {
                ...clinicalEval,
                recommendedNutrients: plan.recommendedNutrients,
                contraindications: plan.contraindications,
                requiresNutritionistReview: plan.requiresNutritionistReview,
                reviewReason: plan.reviewReason,
                safetyFlags: plan.safetyFlags,
            };
            if (plan.domainScores && Object.keys(plan.domainScores).length > 0) {
                domainScores = { ...domainScores, ...plan.domainScores };
            }
            if (plan.overallScore != null && bodyScore === 0) {
                bodyScore = plan.overallScore;
            }
        }

        const stackBodyScores = {
            ...bodyScores,
            ...domainScores,
            overallScore: bodyScore,
            bodyScore,
            severityIndices,
        };

        const stackResult = await resolveStackForAdmin({
            questionnaire,
            secondaryQuestionnaire,
            labs,
            bodyScores: stackBodyScores,
            nutrientCandidates: recommendedNutrients,
            deficiencyNutrients: nutrientsFromDeficiencies(deficiencies),
            signal,
        });

        if (!stackResult) {
            const providerNote = provider === 'claude'
                ? ' Claude IPD generation still requires a supplement stack first (built via OpenAI rulebooks).'
                : '';
            return {
                success: false,
                error: `Stack & pricing generation failed — could not build mandatory SKUs from the stack engine or from assessment nutrients/deficiencies.${providerNote} Check OPENAI_API_KEY, SKU master, and Admin → OpenAI Files.`,
            };
        }
        stack = enrichStack(stackResult.stack);
        pricing = { ...stackResult.pricing, finalMRP: stackResult.pricing.price };
        if (stackResult.diet) dietGuidance = stackResult.diet as unknown as Record<string, unknown>;
        console.log('[IPD AdminRegenerate] Stack resolved —', stack.mandatory.length, 'mandatory,', stack.optional.length, 'optional SKUs. MRP:', (pricing as any).finalMRP ?? 'N/A');
    } else if (!pricing && stack) {
        // Stack exists but pricing is missing — recalculate locally as fallback
        console.log('[IPD AdminRegenerate] Pricing missing — recalculating via local engine...');
        const allSkus = [...(stack.mandatory || []), ...(stack.optional || [])] as DynamicStackItem[];
        if (allSkus.length > 0) {
            pricing = await resolveStackPricingFromExcel(stack, null);
        }
    }

    if (stack?.mandatory?.length) {
        stack = enrichStack(stack);
        pricing = await resolveStackPricingFromExcel(stack, pricing);
    }

    // Pre-flight: validate all critical data before calling LLM
    const preflightMissing: string[] = [];
    if (!stack?.mandatory?.length) preflightMissing.push('supplement stack (mandatory SKUs)');
    if (!pricing) preflightMissing.push('pricing');
    if (!questionnaire || Object.keys(questionnaire).length === 0) preflightMissing.push('questionnaire responses');
    if (!Object.keys(domainScores).length) preflightMissing.push('domain scores');
    if (bodyScore === 0) preflightMissing.push('body score');

    if (preflightMissing.length > 0) {
        const stackHint = preflightMissing.includes('supplement stack (mandatory SKUs)')
            ? ' For DATA_CAPTURED cases, the plan + stack pipeline must succeed (OpenAI rulebooks + SKU master).'
            : '';
        return {
            success: false,
            error: `Cannot generate IPD — missing critical data: ${preflightMissing.join(', ')}.${stackHint} Ensure the user completed the quiz and the assessment is scored.`,
        };
    }

    if (!stack) {
        return { success: false, error: 'Cannot generate IPD — supplement stack is missing.' };
    }

    console.log('[IPD AdminRegenerate] Patient:', ipd.user.name, '| Body score:', bodyScore, '| Deficiencies:', deficiencies.length, '| Stack:', stack.mandatory.length, 'mandatory SKUs | MRP:', (pricing as any).finalMRP ?? (pricing as any).price ?? 'N/A', '| Provider:', provider);

    const bloodForIpd = await prepareBloodReportForIpdGeneration(ipd.userId);
    const bloodReportText = bloodForIpd.bloodReportText;

    // Use structured labs if already parsed, otherwise derive from blood report text
    let resolvedLabs = (bloodForIpd.labs ?? labs) as Record<string, unknown> | null;

    if (!resolvedLabs && bloodReportText) {
        console.log('[IPD AdminRegenerate] No structured labs found — parsing blood report text via Lab Rulebook LLM...');
        const parsed = await parseBloodReportToLabs(bloodReportText, {
            reportId: bloodForIpd.reportId ?? undefined,
            patientGender: ipd.user.gender,
            patientAge: ipd.user.age,
            signal,
        });
        if (parsed) {
            console.log(`[IPD AdminRegenerate] Blood report parsed — ${parsed.length} markers extracted`);
            resolvedLabs = parsed as unknown as Record<string, unknown>;
        } else {
            console.warn('[IPD AdminRegenerate] Lab parsing returned null — IPD will proceed without structured labs');
        }
    } else if (bloodForIpd.hasBloodData) {
        console.log(
            '[IPD AdminRegenerate] Blood data for IPD:',
            bloodReportText ? `transcription (${bloodReportText.length} chars)` : 'structured labs only',
        );
    }

    const generateFn = provider === 'claude' ? generateIPDClaude : generateIPD;
    const ipdResult = await generateFn({
        patientId: ipd.userId,
        patientName: ipd.user.name,
        patientAge: ipd.user.age,
        patientGender: ipd.user.gender,
        questionnaire,
        labs: resolvedLabs,
        bloodReportText,
        severityIndices,
        domainScores,
        bodyScore,
        deficiencies,
        planCategories,
        preliminaryLlmPack,
        stack,
        pricing,
        dietGuidance,
        clinicalEvaluation: clinicalEval,
        safetyFlags: (clinicalEval.safetyFlags ?? null) as Record<string, unknown> | null,
        recommendedNutrients,
        signal,
    });

    if (!ipdResult) {
        const hint = provider === 'claude'
            ? 'Check ANTHROPIC_API_KEY and upload all rulebook files in Admin → Anthropic Files (sync from env IDs).'
            : 'Check OPENAI_API_KEY and file IDs in Admin → OpenAI Files.';
        return { success: false, error: `IPD generation failed (${provider}) — ${hint}` };
    }

    const updatedClinical: Prisma.InputJsonValue = JSON.parse(JSON.stringify(
        resetAdminApprovalFields({
            ...clinicalEval,
            recommendedNutrients,
            // Always write the resolved stack (may have been re-run by LLM above)
            stack,
            ipdSections: ipdResult.sections,
            ipdMetadata: ipdResult.metadata,
            deficiencies,
            planCategories,
            preliminaryLlmPack: preliminaryLlmPack ?? null,
            severityIndices,
            domainScores,
            bodyScore,
        }),
    ));

    const latestVersionRow = await prisma.iPD.findFirst({
        where: { userId: ipd.userId },
        orderBy: { version: 'desc' },
        select: { version: true },
    });
    const nextVersion = (latestVersionRow?.version ?? 0) + 1;

    const generationFileRefs = await captureIpdGenerationFileRefs({
        provider,
        stackRegenerated,
    });
    const generationFileRefsPayload = await generationFileRefsCreatePayload(generationFileRefs);

    const createdIpd = await prisma.iPD.create({
        data: {
            userId: ipd.userId,
            version: nextVersion,
            state: 'STACK_GENERATED',
            reportType: resolvedLabs ? 'final' : ipd.reportType,
            // Both default on the model, so leaving them out quietly moved a Month 2 plan back to
            // cycle 1 and dropped the founders discount. Carry them from the version being rebuilt.
            cycleNumber: ipd.cycleNumber,
            foundersDiscount: ipd.foundersDiscount,
            questionnaire: questionnaire as unknown as Prisma.InputJsonValue,
            secondaryQuestionnaire: secondaryQuestionnaire as Prisma.InputJsonValue,
            clinicalEvaluation: updatedClinical,
            bodyScores: JSON.parse(JSON.stringify({
                ...bodyScores,
                overallScore: bodyScore,
                severityIndices,
                ...domainScores,
            })) as Prisma.InputJsonValue,
            nutrientPlan: JSON.parse(JSON.stringify({
                ...(ipd.nutrientPlan as Record<string, unknown> ?? {}),
                ...(dietGuidance ? { dietGuidance } : {}),
            })) as Prisma.InputJsonValue,
            ...(resolvedLabs != null ? { labs: JSON.parse(JSON.stringify(resolvedLabs)) as Prisma.InputJsonValue } : {}),
            ...(pricing != null ? { pricing: JSON.parse(JSON.stringify(pricing)) as Prisma.InputJsonValue } : {}),
            ...(ipd.rulebookVersions != null ? { rulebookVersions: ipd.rulebookVersions as Prisma.InputJsonValue } : {}),
            ...generationFileRefsPayload,
        },
    });

    await prisma.iPDChangeLog.create({
        data: {
            ipdId: createdIpd.id,
            actor: 'admin',
            action: 'regenerate',
            summary: `IPD regenerated: ${ipdResult.sections.length} sections, ${ipdResult.metadata.activeModes?.length ?? 0} modes`,
            diff: JSON.parse(JSON.stringify({
                sourceIpdId: ipdId,
                sourceVersion: ipd.version,
                createdIpdId: createdIpd.id,
                createdVersion: createdIpd.version,
                sectionCount: ipdResult.sections.length,
                activeModes: ipdResult.metadata.activeModes,
                escalationMode: ipdResult.metadata.escalationMode,
                finalMRP: ipdResult.metadata.finalMRP,
                bodyScore,
                deficienciesCount: deficiencies.length,
                ...(Object.keys(generationFileRefsPayload).length > 0 ? { generationFileRefs } : {}),
            })) as Prisma.InputJsonValue,
        },
    });

    return {
        success: true,
        ipdId: createdIpd.id,
        version: createdIpd.version,
        sectionCount: ipdResult.sections.length,
        activeModes: ipdResult.metadata.activeModes,
        escalationMode: ipdResult.metadata.escalationMode,
        finalMRP: ipdResult.metadata.finalMRP,
        dataUsed: {
            bodyScore,
            deficienciesCount: deficiencies.length,
            domainScoresCount: Object.keys(domainScores).length,
            severityIndicesCount: Object.keys(severityIndices).length,
            hasLabs: resolvedLabs != null,
            hasPreliminaryPack: preliminaryLlmPack != null,
        },
    };
}

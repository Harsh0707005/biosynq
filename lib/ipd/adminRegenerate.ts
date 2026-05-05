import { prisma } from '@/lib/prisma/db';
import { generateIPD } from '@/lib/ipd/generateIPD';
import { generateIPDClaude } from '@/lib/ipd/generateIPDClaude';
import { runStackAndPricingEngine } from '@/lib/stack-generation/llmStackAndPricing';
import { calculateDynamicPricing, type DynamicStackItem } from '@/lib/pricing/dynamicPricing';
import { Prisma } from '@prisma/client';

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

export async function runAdminIPDRegenerate(ipdId: string, provider: 'openai' | 'claude' = 'openai'): Promise<AdminRegenerateResult> {
    const ipd = await prisma.iPD.findUnique({
        where: { id: ipdId },
        include: { user: { select: { id: true, name: true, age: true, gender: true } } },
    });
    if (!ipd) return { success: false, error: 'IPD not found' };

    const assessment = await prisma.userAssessment.findFirst({
        where: { userId: ipd.userId },
        orderBy: { createdAt: 'desc' },
    });

    const bloodReport = await prisma.bloodReport.findFirst({
        where: { userId: ipd.userId, status: { in: ['completed', 'analyzed'] } },
        orderBy: { createdAt: 'desc' },
    });

    const questionnaire = (ipd.questionnaire ?? assessment?.answersJson ?? {}) as Record<string, unknown>;
    const bodyScores = (ipd.bodyScores ?? {}) as Record<string, unknown>;
    const clinicalEval = (ipd.clinicalEvaluation ?? {}) as Record<string, unknown>;
    const labs = (bloodReport?.results ?? ipd.labs ?? null) as Record<string, unknown> | null;

    const assessmentSeverity = (assessment?.severityIndices ?? {}) as Record<string, number>;
    const ipdSeverity = (bodyScores.severityIndices ?? {}) as Record<string, number>;
    const severityIndices = Object.keys(assessmentSeverity).length > 0 ? assessmentSeverity : ipdSeverity;

    const assessmentDomains = (assessment?.domainScores ?? {}) as Record<string, number>;
    const domainScores: Record<string, number> = {};
    const domainKeys = ['energy', 'sleep', 'stress', 'gut', 'skinHair', 'skin_hair', 'hormonal', 'metabolic', 'inflammation', 'nutrientResilience', 'immunity', 'immunityScore', 'energyScore', 'sleepScore'];
    if (Object.keys(assessmentDomains).length > 0) {
        Object.assign(domainScores, assessmentDomains);
    } else {
        for (const k of domainKeys) {
            if (typeof bodyScores[k] === 'number') domainScores[k] = bodyScores[k] as number;
        }
    }

    const bodyScore = (assessment?.bodyScore ?? bodyScores.overallScore ?? bodyScores.bodyScore ?? 0) as number;

    const deficiencies = (
        assessment?.deficiencies ??
        clinicalEval.deficiencies ??
        []
    ) as Array<{ name: string; severity: string; description: string }>;

    const planCategories = (assessment?.planCategories ?? []) as string[];
    const preliminaryLlmPack = (assessment?.preliminaryLlmPack ?? null) as Record<string, unknown> | null;
    let stack = (clinicalEval.stack ?? null) as { mandatory: unknown[]; optional: unknown[] } | null;
    const recommendedNutrients = (clinicalEval.recommendedNutrients ?? []) as Array<{ name: string; priority: string; reason: string; dosage?: string }>;
    let dietGuidance = ((ipd.nutrientPlan as Record<string, unknown> | null)?.dietGuidance ?? null) as Record<string, unknown> | null;
    let pricing = (ipd.pricing ?? null) as Record<string, unknown> | null;

    const stackMandatoryCount = (stack?.mandatory?.length ?? 0);
    if (!stack || stackMandatoryCount === 0) {
        // Stack is missing from the old IPD — re-run the full LLM stack & pricing engine
        console.log('[IPD AdminRegenerate] Stack missing from IPD — re-running stack & pricing LLM engine...');
        const stackResult = await runStackAndPricingEngine({
            questionnaire: questionnaire as any,
            secondaryQuestionnaire: (ipd.secondaryQuestionnaire ?? {}) as Record<string, any>,
            labs,
            bodyScores: bodyScores as Record<string, any>,
        });
        if (!stackResult) {
            return {
                success: false,
                error: 'Stack & pricing generation failed — check OpenAI API key and that all required file IDs (CLINICAL_RULEBOOK, SKU_MASTER_LIST, PRICING_RULEBOOK, etc.) are uploaded in the admin panel. Cannot generate IPD without a supplement stack.',
            };
        }
        stack = stackResult.stack;
        pricing = { ...stackResult.pricing, finalMRP: stackResult.pricing.price };
        if (stackResult.diet) dietGuidance = stackResult.diet as unknown as Record<string, unknown>;
        console.log('[IPD AdminRegenerate] Stack re-run done —', stack.mandatory.length, 'mandatory,', stack.optional.length, 'optional SKUs. MRP:', (pricing as any).finalMRP ?? 'N/A');
    } else if (!pricing) {
        // Stack exists but pricing is missing — recalculate locally as fallback
        console.log('[IPD AdminRegenerate] Pricing missing — recalculating via local engine...');
        const allSkus = [...(stack.mandatory || []), ...(stack.optional || [])] as DynamicStackItem[];
        if (allSkus.length > 0) {
            pricing = calculateDynamicPricing(allSkus) as unknown as Record<string, unknown>;
        }
    }

    // Pre-flight: validate all critical data before calling LLM
    const preflightMissing: string[] = [];
    if (!stack?.mandatory?.length) preflightMissing.push('supplement stack (mandatory SKUs)');
    if (!pricing) preflightMissing.push('pricing');
    if (!questionnaire || Object.keys(questionnaire).length === 0) preflightMissing.push('questionnaire responses');
    if (!Object.keys(domainScores).length) preflightMissing.push('domain scores');
    if (bodyScore === 0) preflightMissing.push('body score');

    if (preflightMissing.length > 0) {
        return {
            success: false,
            error: `Cannot generate IPD — missing critical data: ${preflightMissing.join(', ')}. Check that the user has completed the questionnaire and that the assessment has been scored.`,
        };
    }

    console.log('[IPD AdminRegenerate] Patient:', ipd.user.name, '| Body score:', bodyScore, '| Deficiencies:', deficiencies.length, '| Stack:', stack.mandatory.length, 'mandatory SKUs | MRP:', (pricing as any).finalMRP ?? (pricing as any).price ?? 'N/A', '| Provider:', provider);

    const generateFn = provider === 'claude' ? generateIPDClaude : generateIPD;
    const ipdResult = await generateFn({
        patientId: ipd.userId,
        patientName: ipd.user.name,
        patientAge: ipd.user.age,
        patientGender: ipd.user.gender,
        questionnaire,
        labs,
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
    });

    if (!ipdResult) {
        return { success: false, error: 'IPD generation failed — check OpenAI config and file IDs' };
    }

    const updatedClinical: Prisma.InputJsonValue = JSON.parse(JSON.stringify({
        ...clinicalEval,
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
    }));

    const latestVersionRow = await prisma.iPD.findFirst({
        where: { userId: ipd.userId },
        orderBy: { version: 'desc' },
        select: { version: true },
    });
    const nextVersion = (latestVersionRow?.version ?? 0) + 1;

    const createdIpd = await prisma.iPD.create({
        data: {
            userId: ipd.userId,
            version: nextVersion,
            state: 'STACK_GENERATED',
            reportType: labs ? 'final' : ipd.reportType,
            questionnaire: (ipd.questionnaire ?? {}) as Prisma.InputJsonValue,
            secondaryQuestionnaire: (ipd.secondaryQuestionnaire ?? {}) as Prisma.InputJsonValue,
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
            ...(labs != null ? { labs: JSON.parse(JSON.stringify(labs)) as Prisma.InputJsonValue } : {}),
            ...(pricing != null ? { pricing: JSON.parse(JSON.stringify(pricing)) as Prisma.InputJsonValue } : {}),
            ...(ipd.rulebookVersions != null ? { rulebookVersions: ipd.rulebookVersions as Prisma.InputJsonValue } : {}),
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
            hasLabs: labs != null,
            hasPreliminaryPack: preliminaryLlmPack != null,
        },
    };
}

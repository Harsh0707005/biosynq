import { prisma } from '@/lib/prisma/db';
import { generateIPD } from '@/lib/ipd/generateIPD';
import { generateIPDClaude } from '@/lib/ipd/generateIPDClaude';
import { runStackAndPricingEngine } from '@/lib/stack-generation/llmStackAndPricing';
import { buildFallbackStackFromNutrients } from '@/lib/stack-generation/fallbackStack';
import { calculateDynamicPricing, type DynamicStackItem } from '@/lib/pricing/dynamicPricing';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { resolveStackPricingFromExcel } from '@/lib/pricing/resolveStackPricing';
import { Prisma } from '@prisma/client';
import { resetAdminApprovalFields } from '@/lib/ipd/adminApproval';
import { captureIpdGenerationFileRefs } from '@/lib/ipd/generationFileRefs';
import { generationFileRefsCreatePayload } from '@/lib/ipd/generationFileRefsDb';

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

    await ensureSkuMasterLoaded();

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
    const stackRegenerated = !stack || stackMandatoryCount === 0;
    if (stackRegenerated) {
        // Stack is missing — always uses OpenAI stack engine (even when IPD provider is Claude)
        console.log(`[IPD AdminRegenerate] Stack missing from IPD — re-running stack & pricing LLM engine (OpenAI; IPD provider=${provider})...`);
        let stackResult = await runStackAndPricingEngine({
            questionnaire: questionnaire as any,
            secondaryQuestionnaire: (ipd.secondaryQuestionnaire ?? {}) as Record<string, any>,
            labs,
            bodyScores: bodyScores as Record<string, any>,
        });

        if (!stackResult && recommendedNutrients.length > 0) {
            console.warn('[IPD AdminRegenerate] OpenAI stack engine failed — trying fallback from recommendedNutrients...');
            stackResult = buildFallbackStackFromNutrients(recommendedNutrients);
        }

        if (!stackResult) {
            const providerNote = provider === 'claude'
                ? ' Claude IPD generation still requires a supplement stack first (built via OpenAI rulebooks).'
                : '';
            return {
                success: false,
                error: `Stack & pricing generation failed — OpenAI could not produce valid JSON, and no SKUs could be mapped from recommended nutrients.${providerNote} Check OPENAI_API_KEY and upload all rulebook files in Admin → OpenAI Files.`,
            };
        }
        stack = stackResult.stack;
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
        return {
            success: false,
            error: `Cannot generate IPD — missing critical data: ${preflightMissing.join(', ')}. Check that the user has completed the questionnaire and that the assessment has been scored.`,
        };
    }

    if (!stack) {
        return { success: false, error: 'Cannot generate IPD — supplement stack is missing.' };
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
        const hint = provider === 'claude'
            ? 'Check ANTHROPIC_API_KEY and upload all rulebook files in Admin → Anthropic Files (sync from env IDs).'
            : 'Check OPENAI_API_KEY and file IDs in Admin → OpenAI Files.';
        return { success: false, error: `IPD generation failed (${provider}) — ${hint}` };
    }

    const updatedClinical: Prisma.InputJsonValue = JSON.parse(JSON.stringify(
        resetAdminApprovalFields({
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
            hasLabs: labs != null,
            hasPreliminaryPack: preliminaryLlmPack != null,
        },
    };
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { generateIPD } from '@/lib/ipd/generateIPD';
import { calculateDynamicPricing, type DynamicStackItem } from '@/lib/pricing/dynamicPricing';
import { Prisma } from '@prisma/client';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;

    // ── Fetch IPD + user ───────────────────────────────────────────────
    const ipd = await prisma.iPD.findUnique({
        where: { id },
        include: { user: { select: { id: true, name: true, age: true, gender: true } } },
    });
    if (!ipd) return NextResponse.json({ error: 'IPD not found' }, { status: 404 });

    // ── Fetch latest UserAssessment (preliminary scoring — the ground truth) ─
    const assessment = await prisma.userAssessment.findFirst({
        where: { userId: ipd.userId },
        orderBy: { createdAt: 'desc' },
    });

    // ── Fetch latest blood report results ─────────────────────────────
    const bloodReport = await prisma.bloodReport.findFirst({
        where: { userId: ipd.userId, status: { in: ['completed', 'analyzed'] } },
        orderBy: { createdAt: 'desc' },
    });

    // ── IPD stored fields ──────────────────────────────────────────────
    const questionnaire = (ipd.questionnaire ?? assessment?.answersJson ?? {}) as Record<string, unknown>;
    const bodyScores = (ipd.bodyScores ?? {}) as Record<string, unknown>;
    const clinicalEval = (ipd.clinicalEvaluation ?? {}) as Record<string, unknown>;
    const labs = (bloodReport?.results ?? ipd.labs ?? null) as Record<string, unknown> | null;

    // ── Severity indices — prefer UserAssessment (deterministic, always correct) ─
    const assessmentSeverity = (assessment?.severityIndices ?? {}) as Record<string, number>;
    const ipdSeverity = (bodyScores.severityIndices ?? {}) as Record<string, number>;
    const severityIndices = Object.keys(assessmentSeverity).length > 0 ? assessmentSeverity : ipdSeverity;

    // ── Domain scores — prefer UserAssessment ─────────────────────────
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

    // ── Body score — prefer UserAssessment ────────────────────────────
    const bodyScore = (assessment?.bodyScore ?? bodyScores.overallScore ?? bodyScores.bodyScore ?? 0) as number;

    // ── Deficiencies — MUST come from UserAssessment (clinicalEval has none) ─
    const deficiencies = (
        assessment?.deficiencies ??
        clinicalEval.deficiencies ??
        []
    ) as Array<{ name: string; severity: string; description: string }>;

    // ── Plan categories — from UserAssessment ─────────────────────────
    const planCategories = (assessment?.planCategories ?? []) as string[];

    // ── Preliminary LLM pack (AI-generated explanations from the free report) ─
    const preliminaryLlmPack = (assessment?.preliminaryLlmPack ?? null) as Record<string, unknown> | null;

    // ── Stack & recommended nutrients ─────────────────────────────────
    const stack = (clinicalEval.stack ?? null) as { mandatory: unknown[]; optional: unknown[] } | null;
    const recommendedNutrients = (clinicalEval.recommendedNutrients ?? []) as Array<{ name: string; priority: string; reason: string; dosage?: string }>;
    const dietGuidance = ((ipd.nutrientPlan as Record<string, unknown> | null)?.dietGuidance ?? null) as Record<string, unknown> | null;

    // ── Pricing ───────────────────────────────────────────────────────
    let pricing = (ipd.pricing ?? null) as Record<string, unknown> | null;
    if (stack) {
        const allSkus = [...(stack.mandatory || []), ...(stack.optional || [])] as DynamicStackItem[];
        if (allSkus.length > 0) {
            pricing = calculateDynamicPricing(allSkus) as unknown as Record<string, unknown>;
        }
    }

    console.log('[IPD Regenerate] Patient:', ipd.user.name, '| Body score:', bodyScore, '| Deficiencies:', deficiencies.length, '| Domains:', Object.keys(domainScores).length, '| Severity indices:', Object.keys(severityIndices).length);

    // ── Generate ───────────────────────────────────────────────────────
    const ipdResult = await generateIPD({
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
        return NextResponse.json({ error: 'IPD generation failed — check OpenAI config and file IDs' }, { status: 500 });
    }

    // ── Persist — store everything the doctor needs ───────────────────
    const updatedClinical: Prisma.InputJsonValue = JSON.parse(JSON.stringify({
        ...clinicalEval,
        // IPD generation output
        ipdSections: ipdResult.sections,
        ipdMetadata: ipdResult.metadata,
        // Preliminary scoring data (so doctor API doesn't need a separate join)
        deficiencies,
        planCategories,
        preliminaryLlmPack: preliminaryLlmPack ?? null,
        severityIndices,
        domainScores,
        bodyScore,
    }));

    await prisma.iPD.update({
        where: { id },
        data: {
            state: 'STACK_GENERATED',
            clinicalEvaluation: updatedClinical,
            // Authoritative body scores
            bodyScores: JSON.parse(JSON.stringify({
                ...bodyScores,
                overallScore: bodyScore,
                severityIndices,
                ...domainScores,
            })) as Prisma.InputJsonValue,
            // Latest lab results (from actual blood report)
            ...(labs != null ? { labs: JSON.parse(JSON.stringify(labs)) as Prisma.InputJsonValue } : {}),
            ...(pricing != null ? { pricing: JSON.parse(JSON.stringify(pricing)) as Prisma.InputJsonValue } : {}),
        },
    });

    // Audit log
    await prisma.iPDChangeLog.create({
        data: {
            ipdId: id,
            actor: 'admin',
            action: 'regenerate',
            summary: `IPD regenerated: ${ipdResult.sections.length} sections, ${ipdResult.metadata.activeModes?.length ?? 0} modes`,
            diff: JSON.parse(JSON.stringify({
                sectionCount: ipdResult.sections.length,
                activeModes: ipdResult.metadata.activeModes,
                escalationMode: ipdResult.metadata.escalationMode,
                finalMRP: ipdResult.metadata.finalMRP,
                bodyScore,
                deficienciesCount: deficiencies.length,
            })) as Prisma.InputJsonValue,
        },
    });

    return NextResponse.json({
        success: true,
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
    });
}

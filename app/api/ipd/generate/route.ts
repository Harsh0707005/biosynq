import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { generateIPD } from '@/lib/ipd/generateIPD';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { resolveStackPricingFromExcel } from '@/lib/pricing/resolveStackPricing';
import { captureIpdGenerationFileRefs } from '@/lib/ipd/generationFileRefs';
import { generationFileRefsCreatePayload } from '@/lib/ipd/generationFileRefsDb';
import { prepareBloodReportForIpdGeneration } from '@/lib/blood-report/bloodReportContext';
import { enrichQuestionnaireSnapshot } from '@/lib/quiz/questionnaireProfile';
import { notifyAdminsNewIpd } from '@/lib/whatsapp/journey/adminMessages';

/**
 * POST /api/ipd/generate
 *
 * Orchestrates the full IPD generation pipeline (Steps 3-11 of Reporting Governance):
 * 1. Fetches user's assessment (questionnaire + severity indices + domain scores)
 * 2. Fetches blood report (if available)
 * 3. Fetches existing stack & pricing from IPD (if plan/stack already generated)
 * 4. Calls LLM to generate full 17-section IPD
 * 5. Stores IPD in database
 *
 * Prerequisite: User must have completed quiz AND have a STACK_GENERATED IPD.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = session.userId;
    await ensureSkuMasterLoaded();

    // Fetch user profile
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Fetch latest assessment (has questionnaire answers + severity indices + domain scores)
    const assessment = await prisma.userAssessment.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    if (!assessment) {
      return NextResponse.json(
        { error: 'No assessment found. Complete the questionnaire first.' },
        { status: 400 },
      );
    }

    // Fetch latest IPD (should be STACK_GENERATED from plan/stack generation)
    const existingIPD = await prisma.iPD.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    const bloodCtx = await prepareBloodReportForIpdGeneration(userId);

    // Build input data from all sources
    const questionnaire = enrichQuestionnaireSnapshot(assessment.answersJson, {
      severityIndices: (assessment.severityIndices ?? {}) as Record<string, number>,
    }) as Record<string, any>;
    const severityIndices = (assessment.severityIndices ?? {}) as Record<string, number>;
    const domainScores = (assessment.domainScores ?? {}) as Record<string, number>;
    const bodyScore = assessment.bodyScore ?? 0;
    const deficiencies = (assessment.deficiencies ?? []) as Array<{
      name: string;
      severity: string;
      description: string;
    }>;

    const labs = bloodCtx.labs ?? (existingIPD?.labs as Record<string, any> | null) ?? null;
    const bloodReportText = bloodCtx.bloodReportText;

    // Get stack and pricing from existing IPD if available
    const clinicalEval = (existingIPD?.clinicalEvaluation ?? null) as Record<string, any> | null;
    const existingStack = clinicalEval?.stack ?? null;
    const existingPricing = (existingIPD?.pricing ?? null) as Record<string, any> | null;
    const dietGuidance = (existingIPD?.nutrientPlan as any)?.dietGuidance ?? null;

    let pricing = existingPricing;
    if (existingStack) {
      pricing = await resolveStackPricingFromExcel(
        {
          mandatory: existingStack.mandatory || [],
          optional: existingStack.optional || [],
        },
        existingPricing,
      );
    }

    // Generate IPD via LLM
    const ipdResult = await generateIPD({
      patientId: userId,
      patientName: user.name || 'User',
      patientAge: user.age,
      questionnaire,
      labs,
      bloodReportText,
      severityIndices,
      domainScores,
      bodyScore,
      deficiencies,
      planCategories: (assessment.planCategories ?? []) as string[],
      preliminaryLlmPack: (assessment.preliminaryLlmPack ?? null) as Record<string, any> | null,
      stack: existingStack,
      pricing,
      dietGuidance,
      clinicalEvaluation: clinicalEval,
      safetyFlags: clinicalEval?.safetyFlags ?? null,
      recommendedNutrients: (clinicalEval?.recommendedNutrients ?? []) as Array<{ name: string; priority: string; reason: string; dosage?: string }>,
    });

    if (!ipdResult) {
      return NextResponse.json(
        { error: 'IPD generation failed. Please try again.' },
        { status: 500 },
      );
    }

    // Determine new IPD version
    const latestVersion = existingIPD?.version ?? 0;

    const generationFileRefs = await captureIpdGenerationFileRefs({
      provider: 'openai',
      stackRegenerated: false,
    });
    const generationFileRefsPayload = await generationFileRefsCreatePayload(generationFileRefs);

    // Store IPD in database
    const ipd = await prisma.iPD.create({
      data: {
        userId,
        version: latestVersion + 1,
        state: 'IPD_GENERATED',
        reportType: labs ? 'final' : 'preliminary',
        questionnaire,
        secondaryQuestionnaire: questionnaire, // unified in v2
        labs: labs ?? undefined,
        bodyScores: {
          ...domainScores,
          overallScore: bodyScore,
          severityIndices,
        },
        clinicalEvaluation: JSON.parse(JSON.stringify({
          ...clinicalEval,
          ipdSections: ipdResult.sections,
          ipdMetadata: ipdResult.metadata,
        })),
        nutrientPlan: (existingIPD?.nutrientPlan as any) ?? undefined,
        pricing: pricing ?? undefined,
        rulebookVersions: ipdResult.metadata.rulebookVersions,
        ...generationFileRefsPayload,
      },
    });

    void notifyAdminsNewIpd(ipd.id, user.name || 'Unknown patient');

    return NextResponse.json({
      success: true,
      ipdId: ipd.id,
      version: ipd.version,
      state: ipd.state,
      metadata: ipdResult.metadata,
      sectionCount: ipdResult.sections.length,
      activeModes: ipdResult.metadata.activeModes,
      escalationMode: ipdResult.metadata.escalationMode,
    });
  } catch (error) {
    console.error('Error generating IPD:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}

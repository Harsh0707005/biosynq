import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { runStackAndPricingEngine } from '@/lib/stack-generation/llmStackAndPricing';
import { resolveStackPricingFromExcel } from '@/lib/pricing/resolveStackPricing';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { enrichStack } from '@/lib/stack-generation/enrichStackSkuServer';

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get latest final IPD for this user (STACK_GENERATED)
    const ipd = await prisma.iPD.findFirst({
      where: {
        userId: session.userId,
        reportType: 'final',
      },
      orderBy: { version: 'desc' },
    });

    if (!ipd) {
      return NextResponse.json(
        { error: 'No final IPD found for stack/pricing generation' },
        { status: 400 },
      );
    }

    const questionnaire = (ipd.questionnaire ??
      {}) as Record<string, any>;
    const secondaryQuestionnaire = (ipd.secondaryQuestionnaire ??
      {}) as Record<string, any>;
    const labs = (ipd.labs ?? {}) as Record<string, any>;
    const bodyScores = (ipd.bodyScores ??
      {}) as Record<string, any>;

    await ensureSkuMasterLoaded();

    const result = await runStackAndPricingEngine({
      questionnaire,
      secondaryQuestionnaire,
      labs,
      bodyScores,
    });

    if (!result) {
      return NextResponse.json(
        {
          error:
            'Stack & pricing engine could not run (OpenAI unavailable or error)',
        },
        { status: 500 },
      );
    }

    const updatedClinical =
      (ipd.clinicalEvaluation as any) ?? {};

    updatedClinical.stack = enrichStack(result.stack);

    const updatedPricing = await resolveStackPricingFromExcel(
        result.stack,
        result.pricing
            ? { ...result.pricing, finalMRP: result.pricing.price }
            : null,
    );

    const updatedDiet =
      (ipd.nutrientPlan as any) ?? {};
    updatedDiet.dietGuidance = result.diet;

    await prisma.iPD.update({
      where: { id: ipd.id },
      data: {
        clinicalEvaluation: updatedClinical,
        ...(updatedPricing
          ? {
              pricing: JSON.parse(JSON.stringify(updatedPricing)),
            }
          : {}),
        nutrientPlan: updatedDiet,
      },
    });

    return NextResponse.json({
      success: true,
      stack: result.stack,
      pricing: result.pricing,
      diet: result.diet,
    });
  } catch (error) {
    console.error('Stack & Pricing Generation Error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}


import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import {
  calculatePricing,
  type StackItem,
} from '@/lib/pricing/calculatePricing';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Prefer latest *final* IPD for pricing; else latest any IPD (e.g. preliminary)
    let ipd = await prisma.iPD.findFirst({
      where: { userId: session.userId, reportType: 'final' },
      orderBy: { version: 'desc' },
    });
    if (!ipd) {
      ipd = await prisma.iPD.findFirst({
        where: { userId: session.userId },
        orderBy: { version: 'desc' },
      });
    }

    const storedPricing = (ipd?.pricing ?? null) as {
      price?: number;
      finalTier?: string;
      cogsMonthly?: number;
      cbv?: number;
      cmPercent?: number;
      elevationType?: string;
      baseTier?: string;
    } | null;

    const clinical = (ipd?.clinicalEvaluation ?? null) as {
      stack?: {
        mandatory?: StackItem[];
        optional?: StackItem[];
      };
      recommendedNutrients?: Array<{
        name: string;
        dosage?: string;
        priority?: string;
      }>;
    } | null;

    // ── Build the stack items list ──────────────────────────────────
    let stackItems: StackItem[] = [];

    if (clinical?.stack) {
      const mandatory = clinical.stack.mandatory ?? [];
      const optional = clinical.stack.optional ?? [];
      stackItems = [...mandatory, ...optional];
    } else if (clinical?.recommendedNutrients?.length) {
      stackItems = clinical.recommendedNutrients.map((n) => ({
        skuCode: '',
        name: n.name,
      }));
    }

    // ── If still no stack, try preliminary report (deficiencies / nutrient plan) ──
    if (stackItems.length === 0) {
      const prelimReport = await prisma.healthReport.findFirst({
        where: { userId: session.userId, reportType: 'preliminary' },
        orderBy: { createdAt: 'desc' },
      });
      if (prelimReport) {
        const deficiencies = prelimReport.deficiencies as
          | Array<{ name?: string }>
          | string[]
          | null;
        if (Array.isArray(deficiencies)) {
          deficiencies.forEach((d) => {
            const name = typeof d === 'string' ? d : d?.name;
            if (name) stackItems.push({ skuCode: '', name });
          });
        }
        const nutrientPlan = prelimReport.nutrientPlan as
          | Array<{ supplements?: string[]; category?: string }>
          | null;
        if (Array.isArray(nutrientPlan)) {
          nutrientPlan.forEach((card) => {
            const supplements = card?.supplements ?? [];
            supplements.forEach((s) => {
              if (s && !stackItems.some((i) => i.name === s)) {
                stackItems.push({ skuCode: '', name: s });
              }
            });
          });
        }
      }
    }

    // ── Always compute pricing: with stack we get full comparison; empty stack = fixed services only ──
    const localResult = calculatePricing(stackItems);

    const hasValidStoredPrice =
      typeof storedPricing?.price === 'number' && storedPricing.price > 0;

    const price = hasValidStoredPrice
      ? storedPricing!.price!
      : localResult.price;
    const tier =
      hasValidStoredPrice &&
      storedPricing?.finalTier &&
      ['Baseline', 'Priority', 'Complex', 'Critical'].includes(
        storedPricing.finalTier,
      )
        ? storedPricing.finalTier
        : localResult.tier;

    return NextResponse.json({
      price,
      tier,
      comparisonItems: localResult.comparisonItems,
      totalSeparatePrice: localResult.totalSeparatePrice,
      savingsPercent: localResult.savingsPercent,
      cogsMonthly: hasValidStoredPrice
        ? storedPricing!.cogsMonthly
        : localResult.cogsMonthly,
      cbv: localResult.cbv,
      stackCount: stackItems.length,
    });
  } catch (error) {
    console.error('Error fetching current pricing:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}

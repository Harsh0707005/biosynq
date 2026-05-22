import { prisma } from '@/lib/prisma/db';
import { calculatePricing, type StackItem } from '@/lib/pricing/calculatePricing';

export type CurrentKitPricing = {
    price: number;
    tier: string;
    savingsPercent: number | null;
    comparisonItems: ReturnType<typeof calculatePricing>['comparisonItems'];
    totalSeparatePrice: number;
    cogsMonthly: number | undefined;
    cbv: number;
    stackCount: number;
};

/**
 * Same kit price logic as GET /api/pricing/current — IPD stored price (price/finalMRP) or calculated from stack.
 */
export async function getCurrentKitPricing(userId: string): Promise<CurrentKitPricing> {
    let ipd = await prisma.iPD.findFirst({
        where: { userId, state: 'DOCTOR_APPROVED' },
        orderBy: { version: 'desc' },
    });
    if (!ipd) {
        ipd = await prisma.iPD.findFirst({
            where: { userId, reportType: 'final' },
            orderBy: { version: 'desc' },
        });
    }
    if (!ipd) {
        ipd = await prisma.iPD.findFirst({
            where: { userId },
            orderBy: { version: 'desc' },
        });
    }

    const storedPricing = (ipd?.pricing ?? null) as {
        price?: number;
        finalMRP?: number;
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

    if (stackItems.length === 0) {
        const prelimReport = await prisma.healthReport.findFirst({
            where: { userId, reportType: 'preliminary' },
            orderBy: { createdAt: 'desc' },
        });
        if (prelimReport) {
            const deficiencies = prelimReport.deficiencies as Array<{ name?: string }> | string[] | null;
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

    const localResult = calculatePricing(stackItems);

    const storedAmount =
        typeof storedPricing?.price === 'number' && storedPricing.price > 0
            ? storedPricing.price
            : typeof storedPricing?.finalMRP === 'number' && storedPricing.finalMRP > 0
              ? storedPricing.finalMRP
              : null;

    const hasValidStoredPrice = storedAmount !== null;

    const price = hasValidStoredPrice ? storedAmount! : localResult.price;
    const tier =
        hasValidStoredPrice &&
        storedPricing?.finalTier &&
        ['Baseline', 'Priority', 'Complex', 'Critical'].includes(storedPricing.finalTier)
            ? storedPricing.finalTier
            : localResult.tier;

    return {
        price,
        tier,
        savingsPercent: localResult.savingsPercent,
        comparisonItems: localResult.comparisonItems,
        totalSeparatePrice: localResult.totalSeparatePrice,
        cogsMonthly: hasValidStoredPrice ? storedPricing!.cogsMonthly : localResult.cogsMonthly,
        cbv: localResult.cbv,
        stackCount: stackItems.length,
    };
}

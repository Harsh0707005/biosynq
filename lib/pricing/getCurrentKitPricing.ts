import { prisma } from '@/lib/prisma/db';
import { calculatePricing, type StackItem } from '@/lib/pricing/calculatePricing';
import { calculateDynamicPricing } from '@/lib/pricing/dynamicPricing';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';
import { stackToDynamicItems } from '@/lib/pricing/resolveStackPricing';

export type CurrentKitPricing = {
    price: number;
    tier: string;
    savingsPercent: number | null;
    comparisonItems: Array<{ item: string; separatePrice: number }>;
    totalSeparatePrice: number;
    cogsMonthly: number | undefined;
    cbv: number;
    stackCount: number;
};

/**
 * Kit price for checkout/dashboard — always derived from Excel SKU costs when a stack exists.
 */
export async function getCurrentKitPricing(userId: string): Promise<CurrentKitPricing> {
    await ensureSkuMasterLoaded();
    const master = getSkuMaster();

    let ipd = await prisma.iPD.findFirst({
        where: { userId, state: 'ADMIN_APPROVED' },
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
        finalTier?: string;
        finalMRP?: number;
        price?: number;
        mandatoryMRP?: number;
        pricingConfig?: Record<string, number>;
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

    if (clinical?.stack) {
        const dynamicItems = stackToDynamicItems({
            mandatory: clinical.stack.mandatory ?? [],
            optional: clinical.stack.optional ?? [],
        });
        if (dynamicItems.length > 0) {
            // Use the config stored in the IPD so recalculation is consistent with generation time.
            const storedConfig = storedPricing?.pricingConfig as Parameters<typeof calculateDynamicPricing>[2] | undefined;
            const dyn = calculateDynamicPricing(dynamicItems, master, storedConfig);
            // Prefer the price stored in the IPD; fall back to the recalculated value for old IPDs.
            const storedFinalMRP =
                typeof storedPricing?.finalMRP === 'number' && storedPricing.finalMRP > 0
                    ? storedPricing.finalMRP
                    : typeof storedPricing?.price === 'number' && storedPricing.price > 0
                      ? storedPricing.price
                      : null;
            const tier =
                storedPricing?.finalTier &&
                ['Baseline', 'Priority', 'Complex', 'Critical'].includes(storedPricing.finalTier)
                    ? storedPricing.finalTier
                    : 'Kit';
            return {
                price: storedFinalMRP ?? dyn.finalMRP,
                tier,
                savingsPercent: dyn.savingsPercent,
                comparisonItems: dyn.comparisonItems,
                totalSeparatePrice: dyn.totalSeparatePrice,
                cogsMonthly: dyn.cogs,
                cbv: dyn.cbv,
                stackCount: dynamicItems.length,
            };
        }
    }

    const localResult = calculatePricing(stackItems);
    return {
        price: localResult.price,
        tier: localResult.tier,
        savingsPercent: localResult.savingsPercent,
        comparisonItems: localResult.comparisonItems,
        totalSeparatePrice: localResult.totalSeparatePrice,
        cogsMonthly: localResult.cogsMonthly,
        cbv: localResult.cbv,
        stackCount: stackItems.length,
    };
}

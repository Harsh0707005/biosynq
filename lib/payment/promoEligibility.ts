/**
 * The package checkout counts as a first-cycle purchase, whatever the person has bought before.
 *
 * Eligibility was written for kit cycles: month 1 is your first kit, month 2 your renewal. The
 * ₹2,000 package now creates a paid order of its own, so counting those orders made a second
 * package look like a renewal and a third look like no cycle at all — which rejected every
 * code with "not available for your checkout cycle". Buying a package is always the start of a
 * cycle, so that is what it is judged as; a month-2-only code still belongs to the kit
 * checkout, and is still refused here.
 */
export const PACKAGE_CHECKOUT_PAID_KIT_COUNT = 0;

/** Which kit checkout cycle a promo code applies to. */
export type PromoCheckoutCycle = 'MONTH_1' | 'MONTH_2';

export function paidKitCountToCheckoutCycle(paidKitCount: number): PromoCheckoutCycle | null {
    if (paidKitCount === 0) return 'MONTH_1';
    if (paidKitCount === 1) return 'MONTH_2';
    return null;
}

export function isPromoEligibleForPaidKitCount(
    eligibleMonth1: boolean,
    eligibleMonth2: boolean,
    paidKitCount: number,
): boolean {
    const cycle = paidKitCountToCheckoutCycle(paidKitCount);
    if (!cycle) return false;
    if (cycle === 'MONTH_1') return eligibleMonth1;
    return eligibleMonth2;
}

export function formatPromoEligibilityLabel(eligibleMonth1: boolean, eligibleMonth2: boolean): string {
    if (eligibleMonth1 && eligibleMonth2) return 'All';
    if (eligibleMonth1) return 'Month 1';
    if (eligibleMonth2) return 'Month 2';
    return 'None';
}

export function parsePromoEligibility(input: {
    eligibleMonth1?: unknown;
    eligibleMonth2?: unknown;
}): { eligibleMonth1: boolean; eligibleMonth2: boolean } {
    const month1 = input.eligibleMonth1 !== false;
    const month2 = input.eligibleMonth2 !== false;
    if (!month1 && !month2) {
        return { eligibleMonth1: true, eligibleMonth2: true };
    }
    return { eligibleMonth1: month1, eligibleMonth2: month2 };
}

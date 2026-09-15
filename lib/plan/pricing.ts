/** Flat introductory package pricing for the pre-IPD /plan checkout. */

export const PLAN_PACKAGE_PRICE_INR = 2000;
export const PLAN_PACKAGE_LIST_PRICE_INR = 4000;
export const PLAN_THYROCARE_PRICE_INR = 999;
export const PLAN_THYROCARE_LIST_PRICE_INR = 2200;

export type PlanBloodOption = 'thyrocare' | 'upload';

export function resolvePlanCheckoutAmount(bloodOption: PlanBloodOption): {
    packageAmount: number;
    bloodAmount: number;
    totalAmount: number;
} {
    const packageAmount = PLAN_PACKAGE_PRICE_INR;
    const bloodAmount = bloodOption === 'thyrocare' ? PLAN_THYROCARE_PRICE_INR : 0;
    return {
        packageAmount,
        bloodAmount,
        totalAmount: packageAmount + bloodAmount,
    };
}

export function formatInr(amount: number): string {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0,
    }).format(amount);
}

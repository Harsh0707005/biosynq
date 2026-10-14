/** Introductory package pricing for the pre-IPD /plan checkout. */

/** The 30-day personalized package, at its introductory price. */
export const PLAN_PACKAGE_PRICE_INR = 2000;
export const PLAN_PACKAGE_LIST_PRICE_INR = 4000;

/** Every kit after the first costs this, whatever the plan holds: no variable pricing, no add-ons. */
export const MONTHLY_KIT_PRICE_INR = PLAN_PACKAGE_PRICE_INR;

/**
 * Thyrocare home collection, charged on top of the package at an introductory price.
 * Uploading a recent report costs nothing, so that option pays for the package alone.
 */
export const PLAN_BLOOD_PRICE_INR = 999;
export const PLAN_THYROCARE_LIST_PRICE_INR = 2200;

export type PlanBloodOption = 'thyrocare' | 'upload';

export function resolvePlanCheckoutAmount(bloodOption: PlanBloodOption): {
    packageAmount: number;
    bloodAmount: number;
    totalAmount: number;
} {
    const bloodAmount = bloodOption === 'thyrocare' ? PLAN_BLOOD_PRICE_INR : 0;
    return {
        packageAmount: PLAN_PACKAGE_PRICE_INR,
        bloodAmount,
        totalAmount: PLAN_PACKAGE_PRICE_INR + bloodAmount,
    };
}

export function formatInr(amount: number): string {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0,
    }).format(amount);
}

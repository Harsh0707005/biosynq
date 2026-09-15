/** Flat introductory package pricing for the pre-IPD /plan checkout. */

/**
 * Everyone pays this, whatever they choose for blood work. Thyrocare home collection and
 * uploading a recent report are both included, so the choice only decides how markers are
 * collected, never what the person is charged.
 */
export const PLAN_PACKAGE_PRICE_INR = 2000;
export const PLAN_PACKAGE_LIST_PRICE_INR = 4000;
/** Shown struck through as the value of collection that is now included. */
export const PLAN_THYROCARE_LIST_PRICE_INR = 2200;

export type PlanBloodOption = 'thyrocare' | 'upload';

/** The blood option is accepted so callers keep one signature, and ignored: the price is flat. */
export function resolvePlanCheckoutAmount(bloodOption: PlanBloodOption): {
    packageAmount: number;
    bloodAmount: number;
    totalAmount: number;
} {
    void bloodOption;
    return {
        packageAmount: PLAN_PACKAGE_PRICE_INR,
        bloodAmount: 0,
        totalAmount: PLAN_PACKAGE_PRICE_INR,
    };
}

export function formatInr(amount: number): string {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0,
    }).format(amount);
}

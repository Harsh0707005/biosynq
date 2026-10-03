/**
 * Which promo codes a checkout will accept.
 *
 * This is what rejected a perfectly good code with "not available for your checkout cycle":
 * the package checkout was judged on how many paid orders the person had, and the package
 * itself creates one, so a second package looked like a renewal and a third like nothing at all.
 */
import {
    PACKAGE_CHECKOUT_PAID_KIT_COUNT,
    isPromoEligibleForPaidKitCount,
    paidKitCountToCheckoutCycle,
} from '@/lib/payment/promoEligibility';

let fail = 0;
const t = (name: string, ok: boolean, extra = '') => {
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? ` — ${extra}` : ''}`);
};

const BOTH = [true, true] as const;
const MONTH1_ONLY = [true, false] as const;
const MONTH2_ONLY = [false, true] as const;

// ---- the package checkout, which is always the start of a cycle ----
t('a package buyer with no history gets a month-1 code', isPromoEligibleForPaidKitCount(...MONTH1_ONLY, PACKAGE_CHECKOUT_PAID_KIT_COUNT));
t('and an everything code', isPromoEligibleForPaidKitCount(...BOTH, PACKAGE_CHECKOUT_PAID_KIT_COUNT));
t('a month-2-only code is still refused there', !isPromoEligibleForPaidKitCount(...MONTH2_ONLY, PACKAGE_CHECKOUT_PAID_KIT_COUNT));
t('the package checkout is pinned to the first cycle', PACKAGE_CHECKOUT_PAID_KIT_COUNT === 0, String(PACKAGE_CHECKOUT_PAID_KIT_COUNT));

// ---- the kit checkout, which still counts cycles ----
t('a first kit is month 1', paidKitCountToCheckoutCycle(0) === 'MONTH_1');
t('a renewal is month 2', paidKitCountToCheckoutCycle(1) === 'MONTH_2');
t('beyond that there is no cycle', paidKitCountToCheckoutCycle(2) === null);

t('month 1: a month-1 code works', isPromoEligibleForPaidKitCount(...MONTH1_ONLY, 0));
t('month 1: a month-2 code does not', !isPromoEligibleForPaidKitCount(...MONTH2_ONLY, 0));
t('month 2: a month-2 code works', isPromoEligibleForPaidKitCount(...MONTH2_ONLY, 1));
t('month 2: a month-1 code does not', !isPromoEligibleForPaidKitCount(...MONTH1_ONLY, 1));
t('month 3 onwards: nothing applies', !isPromoEligibleForPaidKitCount(...BOTH, 2));

// The exact case reported: an unused everything code, on an account with three paid orders.
t(
    'the reported rejection would no longer happen at the package checkout',
    isPromoEligibleForPaidKitCount(...BOTH, PACKAGE_CHECKOUT_PAID_KIT_COUNT) &&
        !isPromoEligibleForPaidKitCount(...BOTH, 3),
);

console.log(fail === 0 ? '\nALL PROMO ELIGIBILITY TESTS PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);

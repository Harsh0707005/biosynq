import type { Metadata } from 'next';
import PlanThankYou from '@/components/plan/PlanThankYou';

export const metadata: Metadata = {
    title: 'Your order · Uveraa',
    description: 'Your package is reserved. One step left before the rest of your questionnaire.',
};

/** The package order page. Opening it is never a sale: see PLAN_PAYMENT_SUCCESS_PATH. */
export default function PlanOrderPage() {
    return <PlanThankYou />;
}

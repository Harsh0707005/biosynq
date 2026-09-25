import type { Metadata } from 'next';
import PlanThankYou from '@/components/plan/PlanThankYou';

export const metadata: Metadata = {
    title: 'Thank you · Uveraa',
    description: 'Your package is reserved. One step left before the rest of your questionnaire.',
};

export default function PlanThankYouPage() {
    return <PlanThankYou />;
}

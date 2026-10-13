import type { Metadata } from 'next';
import RecalibrationFlow from '@/components/recalibration/RecalibrationFlow';

export const metadata: Metadata = {
    title: 'Monthly check-in · Uveraa',
    robots: { index: false, follow: false },
};

/** The questionnaire that rebuilds next month's plan; it opens on day 21 of the current kit. */
export default function RecalibratePage() {
    return <RecalibrationFlow />;
}

import { redirect } from 'next/navigation';

/** Legacy URL: same blood upload / Thyrocare flow as after the deficiency report (no secondary questionnaire). */
export default function PostPaymentBloodTestRedirectPage() {
    redirect('/funnel/blood-report');
}

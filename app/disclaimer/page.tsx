import type { Metadata } from 'next';
import LegalPage from '@/components/legal/LegalPage';

export const metadata: Metadata = {
    title: 'Medical disclaimer',
    description: 'What Uveraa is and is not: supplements, not medical treatment.',
};

export default function DisclaimerPage() {
    return (
        <LegalPage title="Medical disclaimer" updated="10 October 2026">
            <p>
                <strong>Uveraa is not a substitute for professional medical advice.</strong> Our supplement
                recommendations are based on your blood work and questionnaire, but they are not medical
                treatment. Always consult a doctor before starting any supplement regimen, especially if
                you have an existing condition or take medication.
            </p>

            <h2>Not medical treatment</h2>
            <p>
                Uveraa provides personalised supplement recommendations based on nutritional
                deficiencies. Supplements are not intended to diagnose, treat, cure or prevent any
                disease.
            </p>

            <h2>Individual results vary</h2>
            <p>
                Results depend on genetics, lifestyle, diet and how consistently you take your kit. We do
                not guarantee any specific health outcome.
            </p>

            <h2>How your blood work is read</h2>
            <p>
                Our clinical engine reads your blood work to find deficiencies, and a doctor reviews every
                plan. This is still not a complete medical evaluation.
            </p>

            <h2>Adverse effects</h2>
            <p>
                If you experience an adverse effect, stop taking the supplement and see a healthcare
                provider. In an emergency, contact a hospital.
            </p>
        </LegalPage>
    );
}

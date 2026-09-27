import type { Metadata } from 'next';
import LegalPage from '@/components/legal/LegalPage';

export const metadata: Metadata = {
    title: 'Terms of use',
    description: 'The terms you agree to when you use Uveraa.',
};

export default function TermsPage() {
    return (
        <LegalPage title="Terms of use" updated="27 September 2026">
            <p>
                These terms cover your use of Uveraa and the supplement packages we prepare. By completing
                the assessment or placing an order, you agree to them.
            </p>

            <h2>What Uveraa is, and is not</h2>
            <p>
                Uveraa provides nutritional supplements chosen from your questionnaire answers and blood
                markers, reviewed by a clinical team. It is not a diagnosis, not emergency care, and not a
                replacement for your own doctor. Nothing we send is intended to diagnose, treat, cure or
                prevent any disease. If you have a medical emergency, contact a hospital.
            </p>

            <h2>What we need from you</h2>
            <ul>
                <li>Answer honestly, especially about medicines, conditions and pregnancy. Doses are set from those answers and safety depends on them.</li>
                <li>Upload only your own blood report.</li>
                <li>Tell us if your medicines or conditions change while you are on a plan.</li>
                <li>You must be 18 or older to order.</li>
            </ul>

            <h2>Your report and your data</h2>
            <p>
                Your report and markers belong to you and you may share them with any doctor. How we
                handle your data is set out in our privacy policy.
            </p>

            <h2>Orders, prices and shipping</h2>
            <p>
                Prices are shown before you pay and include what is listed on the plan page. Payment
                reserves your package; dispatch follows 5 to 7 working days after clinical sign-off.
                Refunds are covered by our refund policy.
            </p>

            <h2>Clinical review</h2>
            <p>
                A physician and a pharmacologist review every formulation against your medicines and
                history before anything is filled. They may reduce a dose, remove a supplement, or decide
                you do not need supplementation at all. That decision is final, and is what the refund
                policy covers.
            </p>

            <h2>Limits</h2>
            <p>
                Supplements support nutrition; they are not guaranteed to produce a particular outcome,
                and results differ between people. To the extent the law allows, our liability for any
                claim is limited to what you paid for the package the claim relates to.
            </p>

            <h2>Changes</h2>
            <p>
                We may update these terms. The date above shows when they last changed, and continuing to
                use Uveraa after a change means the new terms apply.
            </p>
        </LegalPage>
    );
}

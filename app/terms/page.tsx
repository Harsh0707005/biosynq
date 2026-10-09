import type { Metadata } from 'next';
import LegalPage from '@/components/legal/LegalPage';

export const metadata: Metadata = {
    title: 'Terms of use',
    description: 'The terms you agree to when you use Uveraa.',
};

export default function TermsPage() {
    return (
        <LegalPage title="Terms of use" updated="10 October 2026">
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

            <h2>Using our site and materials</h2>
            <p>
                The content on Uveraa is licensed to you for personal, non-commercial viewing only. It is
                a licence to view, not a transfer of ownership. You may not:
            </p>
            <ul>
                <li>Copy or modify the materials, or use them for any commercial purpose or public display.</li>
                <li>Decompile or reverse engineer any software on the platform.</li>
                <li>Remove any copyright or other proprietary notice.</li>
                <li>Pass the materials to someone else or mirror them on another server.</li>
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
                A doctor reviews every formulation against your medicines and history before anything is
                filled. They may reduce a dose, remove a supplement, or decide
                you do not need supplementation at all. That decision is final, and is what the refund
                policy covers.
            </p>

            <h2>Limits</h2>
            <p>
                The platform and its materials are provided as they are, without warranties of any kind,
                express or implied, including merchantability, fitness for a particular purpose or
                non-infringement. Supplements support nutrition; they are not guaranteed to produce a
                particular outcome, and results differ between people. Our medical limits are set out in
                the <a href="/disclaimer">medical disclaimer</a>.
            </p>

            <h2>Liability</h2>
            <ul>
                <li>We are not liable for indirect, incidental, special, consequential or punitive damages, including loss of data, profit or business, even if told they were possible.</li>
                <li>To the extent the law allows, our total liability for any claim arising from these terms is capped at what you paid us for services in the previous 12 months.</li>
                <li>We are not responsible for adverse reactions to supplements. If you have one, stop and see a healthcare provider.</li>
            </ul>

            <h2>Governing law</h2>
            <p>
                These terms are governed by the laws of India. Disputes are subject to the exclusive
                jurisdiction of the courts in Indore, Madhya Pradesh.
            </p>

            <h2>Changes</h2>
            <p>
                We may update these terms and will email you about significant changes. The date above shows
                when they last changed, and continuing to use Uveraa after a change means the new terms
                apply.
            </p>
        </LegalPage>
    );
}

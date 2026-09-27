import type { Metadata } from 'next';
import LegalPage from '@/components/legal/LegalPage';

export const metadata: Metadata = {
    title: 'Contact us',
    description: 'How to reach the Uveraa team.',
};

export default function ContactPage() {
    return (
        <LegalPage title="Contact us" updated="27 September 2026">
            <p>
                Questions about your plan, an order, or your blood work all reach the same team. WhatsApp
                is quickest.
            </p>

            <h2>WhatsApp</h2>
            <p>
                <a href="https://wa.me/919536199000">+91 95361 99000</a> — order updates, blood work,
                anything about your kit.
            </p>

            <h2>Email</h2>
            <p>
                <a href="mailto:info@uveraa.com">info@uveraa.com</a> — we reply within one working day.
            </p>

            <h2>Clinical questions</h2>
            <p>
                Questions about doses, interactions with your medicines, or your markers go to the
                clinical team. Send them to the same addresses and say it is clinical, and a doctor or
                nutritionist will answer.
            </p>

            <h2>Your account</h2>
            <p>
                Your report, orders and kit details live on your <a href="/dashboard">dashboard</a>. For a
                copy of your data or to delete your account, write to info@uveraa.com.
            </p>
        </LegalPage>
    );
}

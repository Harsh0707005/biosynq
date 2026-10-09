import type { Metadata } from 'next';
import LegalPage from '@/components/legal/LegalPage';

export const metadata: Metadata = {
    title: 'Privacy policy',
    description: 'What Uveraa collects, why, and who can see it.',
};

export default function PrivacyPage() {
    return (
        <LegalPage title="Privacy policy" updated="10 October 2026">
            <p>
                Uveraa builds a personalized supplement package from what you tell us and what your blood
                work shows. Both are health data, so this page sets out plainly what we hold, why we hold
                it, and who can read it.
            </p>

            <h2>What we collect</h2>
            <ul>
                <li>Your name, age, gender, city, phone number and email, so we know whose plan this is.</li>
                <li>Your questionnaire answers: goals, symptoms, sleep, diet, activity, medicines and conditions.</li>
                <li>Your blood work, either collected by our lab partner or uploaded by you as a report.</li>
                <li>Your orders, deliveries and payment status. Card and UPI details are handled by our payment gateway and never reach our servers.</li>
                <li>Basic usage data such as pages visited, used to understand where people get stuck.</li>
            </ul>

            <h2>Why we hold it</h2>
            <p>
                To read your markers, decide which supplements and doses fit you, have a doctor and
                nutritionist review that decision, ship your kit, and refine it each month. We also use it
                to answer you on WhatsApp and email about your own plan.
            </p>

            <h2>Who can see it</h2>
            <ul>
                <li>The clinical team reviewing your plan: a doctor and our clinical staff.</li>
                <li>Our operations team, to pack and ship your kit.</li>
                <li>Our lab partner (Thyrocare), for the collection and processing of your sample.</li>
                <li>Our courier partner (Rapidshyp), for delivery. They receive your address and contact details only.</li>
                <li>Service providers who run our payments, messaging, email and file storage on our behalf.</li>
            </ul>
            <p>
                We do not sell your data, and we do not share it for advertising. Your report and markers
                are yours: you can ask for a copy and take them to your own doctor.
            </p>

            <h2>How it is kept</h2>
            <p>
                Reports, health data and payment details are encrypted in storage and in transit. Access
                is limited to staff who need it, and that access is logged and monitored. We keep your
                data while your account is active and for a reasonable period afterwards to meet legal,
                tax and medical record-keeping requirements.
            </p>
            <p>
                Our payment, lab and shipping partners have their own privacy policies, and we require
                them to meet data protection standards. If a security breach affects you, we will tell
                you within 72 hours, as the law requires.
            </p>

            <h2>Cookies</h2>
            <p>
                We use cookies to keep you signed in, remember your progress and understand how the site
                is used. You can turn cookies off in your browser settings, though parts of the site may
                stop working.
            </p>

            <h2>Your choices</h2>
            <ul>
                <li>Ask for a copy of what we hold about you, or for a correction.</li>
                <li>Ask us to delete your account and data, where we are not required to keep it.</li>
                <li>Stop marketing messages at any time while still receiving messages about your order.</li>
            </ul>
            <p>
                Write to info@uveraa.com for any of these and we will confirm once it is done. For legal
                questions, our address is Indore, Madhya Pradesh, India, and these policies are governed
                by the laws of India.
            </p>
        </LegalPage>
    );
}

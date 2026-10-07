import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { BRAND, MarketingFooter, MarketingHeader, SectionHeading } from '@/components/marketing/SiteChrome';
import MarkersDialog from '@/components/marketing/MarkersDialog';
import {
    PLAN_BLOOD_PRICE_INR,
    PLAN_PACKAGE_LIST_PRICE_INR,
    PLAN_PACKAGE_PRICE_INR,
    PLAN_THYROCARE_LIST_PRICE_INR,
    formatInr,
} from '@/lib/plan/pricing';
import { REPORT_STALE_DAYS } from '@/lib/blood-report/staleness';

export const metadata: Metadata = {
    title: 'Pricing | Uveraa',
    description:
        'One flat price for your personalised supplement package and an optional home blood test. No subscription, no hidden charges.',
};

const MARKERS = '74+';
const STALE_MONTHS = Math.round(REPORT_STALE_DAYS / 30);
const BLOOD_SAVING = PLAN_THYROCARE_LIST_PRICE_INR - PLAN_BLOOD_PRICE_INR;

const KIT_FEATURES = [
    'Health assessment, free',
    'Clinical team formulation',
    'A 30-day kit of labelled daily sachets',
    'Built from your blood markers, lifestyle and goals',
    'Delivered to your door',
];

const BLOOD_FEATURES = [
    'Home sample collection',
    'Lab testing through Thyrocare',
    'Biomarker analysis by your clinical team',
    'Used to set the exact dose of each supplement',
];

const INCLUDED = [
    { title: 'Health assessment', body: 'A questionnaire on your lifestyle, goals and medical history. Free.' },
    { title: 'Clinical review', body: 'A doctor and a nutritionist read your answers and markers and set each dose.' },
    { title: 'Clinical support', body: 'A direct line to the clinical team on WhatsApp for questions and guidance.' },
    { title: 'Progress tracking', body: 'Your dashboard follows your plan, your kit and your results.' },
];

const STEPS = [
    {
        title: 'Complete the assessment',
        body: 'Answer the first part of the questionnaire. It is free and takes a few minutes.',
    },
    {
        title: 'Reserve your package',
        body: `Pay ${formatInr(PLAN_PACKAGE_PRICE_INR)} for the package, plus ${formatInr(PLAN_BLOOD_PRICE_INR)} if you want us to collect your blood at home.`,
    },
    {
        title: 'Book or upload your blood work',
        body: `Pick a home collection slot, or upload a report you already have. Reports older than ${STALE_MONTHS} months are best replaced.`,
    },
    {
        title: 'Finish your profile',
        body: 'Answer the rest of the questionnaire so your doctor sees the full picture.',
    },
    {
        title: 'Clinical review',
        body: 'Your doctor and nutritionist review your blood work and answers, and release your plan.',
    },
    {
        title: 'Confirm and receive your kit',
        body: 'Review your supplements, confirm your address, and your kit ships. Dispatch is 5 to 7 working days after sign-off.',
    },
];

const FAQS: Array<{ q: string; a: string }> = [
    {
        q: 'Do I have to buy a subscription?',
        a: 'No. There is no subscription and no recurring charge. Your kit covers 30 days, and you decide whether to continue each month.',
    },
    {
        q: 'Is the assessment really free?',
        a: `Yes. The health assessment and the clinical review are included. You pay for your supplement package${'—'}currently ${formatInr(PLAN_PACKAGE_PRICE_INR)}, down from ${formatInr(PLAN_PACKAGE_LIST_PRICE_INR)}.`,
    },
    {
        q: 'Do I need the blood test?',
        a: `Your plan is set by your blood markers, so you need blood work. If you already have a recent report (within ${STALE_MONTHS} months) you can upload it at no cost. Otherwise we collect a sample at home for ${formatInr(PLAN_BLOOD_PRICE_INR)}.`,
    },
    {
        q: 'Are there any hidden charges?',
        a: `No. The package is ${formatInr(PLAN_PACKAGE_PRICE_INR)} and a home blood collection is ${formatInr(PLAN_BLOOD_PRICE_INR)}. The total is shown before you pay.`,
    },
    {
        q: 'Can I reorder my kit?',
        a: 'Yes. Your kit is refined and reshipped each month, and your clinical team confirms each change before it ships. The price for later months is shown to you before you confirm.',
    },
    {
        q: 'Which blood markers do you need?',
        a: `A home collection covers ${MARKERS} markers, including thyroid, lipids, liver and kidney function, blood count, glucose, vitamins B12 and D, iron, minerals, inflammation and hormones. If you upload your own report, a recent one that covers most of these is ideal, and our team will tell you if anything important is missing.`,
    },
    {
        q: 'What payment methods do you accept?',
        a: 'UPI, credit and debit cards, and net banking, through a secure checkout.',
    },
    {
        q: 'How often should I order, and when should I retest?',
        a: 'Each kit is formulated for one month, so order monthly for the best results. We suggest a fresh blood test after about three months so your formula can follow your updated markers.',
    },
    {
        q: 'What if I change my mind or something is wrong?',
        a: 'A doctor can decide you do not need supplementation, and you can stop before your kit ships. Our refund policy sets out exactly what is refundable and when. If anything about your kit is not right, tell us and the clinical team will put it right.',
    },
];

export default function PricingPage() {
    return (
        <div className="min-h-screen bg-white" style={{ fontFamily: 'DM Sans, sans-serif', color: BRAND.ink2 }}>
            <MarketingHeader current="pricing" />

            <main>
                <section style={{ background: BRAND.cream }}>
                    <div className="mx-auto max-w-[1120px] px-5 py-14 text-center sm:px-6 md:py-20">
                        <p
                            className="text-[11.5px] uppercase tracking-[0.14em]"
                            style={{ color: BRAND.orange, fontFamily: 'DM Mono, ui-monospace, monospace' }}
                        >
                            Pricing
                        </p>
                        <h1
                            className="mx-auto mt-3 max-w-3xl text-[36px] leading-[1.08] sm:text-[52px]"
                            style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: BRAND.ink }}
                        >
                            Simple, transparent pricing
                        </h1>
                        <p className="mx-auto mt-5 max-w-2xl text-[16.5px] leading-relaxed">
                            No subscription, no hidden charges. The assessment and clinical review are free. You pay for
                            your personalised kit, and for blood work if you need it.
                        </p>
                    </div>
                </section>

                {/* The two prices */}
                <section className="mx-auto max-w-[1120px] px-5 sm:px-6">
                    <div className="-mt-8 grid gap-5 md:grid-cols-2">
                        <article
                            className="flex flex-col rounded-3xl border-2 bg-white p-7 shadow-sm sm:p-9"
                            style={{ borderColor: BRAND.orange }}
                        >
                            <p className="text-[11.5px] uppercase tracking-[0.14em]" style={{ color: BRAND.orange, fontFamily: 'DM Mono, monospace' }}>
                                The package
                            </p>
                            <h2 className="mt-2 text-[26px]" style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: BRAND.ink }}>
                                Personalised supplement kit
                            </h2>
                            <p className="mt-2 text-[14.5px]">Your 30-day kit of daily sachets, formulated by our clinical team.</p>

                            <div className="mt-6 flex flex-wrap items-baseline gap-x-3">
                                <span className="text-[48px] leading-none" style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: BRAND.ink }}>
                                    {formatInr(PLAN_PACKAGE_PRICE_INR)}
                                </span>
                                <span className="text-[16px] line-through" style={{ color: BRAND.muted }}>
                                    {formatInr(PLAN_PACKAGE_LIST_PRICE_INR)}
                                </span>
                                <span className="text-[14px]">for 30 days</span>
                            </div>
                            <p className="mt-2 text-[13.5px] font-semibold" style={{ color: '#1B5E3F' }}>
                                One flat price, however many supplements your plan needs.
                            </p>

                            <ul className="mt-6 space-y-2.5 text-[14.5px]">
                                {KIT_FEATURES.map((f) => (
                                    <li key={f} className="flex gap-2.5">
                                        <Check size={16} className="mt-0.5 shrink-0" style={{ color: '#1B5E3F' }} />
                                        {f}
                                    </li>
                                ))}
                            </ul>
                            <Link
                                href="/start"
                                className="mt-8 inline-flex items-center justify-center gap-2 rounded-full px-6 py-3.5 text-[15px] font-semibold text-white"
                                style={{ background: BRAND.orange }}
                            >
                                Get started
                                <ArrowRight size={16} />
                            </Link>
                        </article>

                        <article className="flex flex-col rounded-3xl border bg-white p-7 sm:p-9" style={{ borderColor: BRAND.hairline }}>
                            <p className="text-[11.5px] uppercase tracking-[0.14em]" style={{ color: BRAND.muted, fontFamily: 'DM Mono, monospace' }}>
                                Add-on
                            </p>
                            <h2 className="mt-2 text-[26px]" style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: BRAND.ink }}>
                                Home blood test
                            </h2>
                            <p className="mt-2 text-[14.5px]">Complete blood work, collected at home, to set your doses.</p>

                            <div className="mt-6 flex flex-wrap items-baseline gap-x-3">
                                <span className="text-[48px] leading-none" style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: BRAND.ink }}>
                                    {formatInr(PLAN_BLOOD_PRICE_INR)}
                                </span>
                                <span className="text-[16px] line-through" style={{ color: BRAND.muted }}>
                                    {formatInr(PLAN_THYROCARE_LIST_PRICE_INR)}
                                </span>
                                <span className="text-[14px]">one time</span>
                            </div>
                            <p className="mt-2 text-[13.5px]" style={{ color: BRAND.ink2 }}>
                                You save {formatInr(BLOOD_SAVING)}. Free if you upload a report from the last {STALE_MONTHS}{' '}
                                months instead.
                            </p>

                            <ul className="mt-6 space-y-2.5 text-[14.5px]">
                                <li className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                    <span className="flex gap-2.5">
                                        <Check size={16} className="mt-0.5 shrink-0" style={{ color: '#1B5E3F' }} />
                                        <span>
                                            <strong>{MARKERS} biomarkers</strong>
                                        </span>
                                    </span>
                                    <MarkersDialog count={MARKERS} />
                                </li>
                                {BLOOD_FEATURES.map((f) => (
                                    <li key={f} className="flex gap-2.5">
                                        <Check size={16} className="mt-0.5 shrink-0" style={{ color: '#1B5E3F' }} />
                                        {f}
                                    </li>
                                ))}
                            </ul>
                            <Link
                                href="/plan"
                                className="mt-8 inline-flex items-center justify-center gap-2 rounded-full border px-6 py-3.5 text-[15px] font-semibold"
                                style={{ borderColor: BRAND.ink, color: BRAND.ink }}
                            >
                                See the package with blood work
                                <ArrowRight size={16} />
                            </Link>
                        </article>
                    </div>

                    <div className="mt-6 rounded-3xl px-6 py-8 text-center sm:px-10" style={{ background: BRAND.cream2 }}>
                        <h3 className="text-[22px]" style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: BRAND.ink }}>
                            No subscription. No lock-in.
                        </h3>
                        <p className="mx-auto mt-2 max-w-xl text-[14.5px] leading-relaxed">
                            Order when you need to. There are no recurring charges and no hidden fees, so you stay in
                            control.
                        </p>
                    </div>
                </section>

                {/* Included */}
                <section className="mx-auto max-w-[1120px] px-5 py-16 sm:px-6 md:py-24">
                    <SectionHeading eyebrow="Included" title="What you get at no extra cost" align="center" />
                    <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {INCLUDED.map((item) => (
                            <article key={item.title} className="rounded-3xl border p-6" style={{ borderColor: BRAND.hairline, background: BRAND.cream }}>
                                <h3 className="text-[17px] font-semibold" style={{ color: BRAND.ink }}>
                                    {item.title}
                                </h3>
                                <p className="mt-2 text-[14px] leading-relaxed">{item.body}</p>
                            </article>
                        ))}
                    </div>
                </section>

                {/* How it works */}
                <section className="mx-auto max-w-[1120px] px-5 sm:px-6">
                    <SectionHeading eyebrow="How it works" title="From assessment to your door" align="center" />
                    <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {STEPS.map((s, i) => (
                            <li key={s.title} className="rounded-3xl border bg-white p-6" style={{ borderColor: BRAND.hairline }}>
                                <span
                                    className="flex size-9 items-center justify-center rounded-full text-[14px] font-semibold text-white"
                                    style={{ background: BRAND.orange }}
                                >
                                    {i + 1}
                                </span>
                                <h3 className="mt-3 text-[17px] font-semibold" style={{ color: BRAND.ink }}>
                                    {s.title}
                                </h3>
                                <p className="mt-1.5 text-[14px] leading-relaxed">{s.body}</p>
                            </li>
                        ))}
                    </ol>
                </section>

                {/* FAQ */}
                <section id="faq" className="mx-auto max-w-[820px] scroll-mt-24 px-5 py-16 sm:px-6 md:py-24">
                    <SectionHeading eyebrow="FAQ" title="Pricing questions" align="center" />
                    <div className="mt-8 divide-y divide-[#E7DECF] rounded-3xl border bg-white" style={{ borderColor: BRAND.hairline }}>
                        {FAQS.map((f) => (
                            <details key={f.q} className="group px-6 py-4">
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15.5px] font-semibold [&::-webkit-details-marker]:hidden" style={{ color: BRAND.ink }}>
                                    {f.q}
                                    <span className="text-[20px] transition-transform group-open:rotate-45" style={{ color: BRAND.orange }} aria-hidden>
                                        +
                                    </span>
                                </summary>
                                <p className="mt-3 text-[14.5px] leading-relaxed">
                                    {f.a}
                                    {f.q.startsWith('What if I change') && (
                                        <>
                                            {' '}
                                            <Link href="/refund" className="underline" style={{ color: BRAND.orange }}>
                                                Read the refund policy
                                            </Link>
                                            .
                                        </>
                                    )}
                                </p>
                            </details>
                        ))}
                    </div>
                </section>
            </main>

            <MarketingFooter />
        </div>
    );
}

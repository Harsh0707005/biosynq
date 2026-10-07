import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Droplet, FlaskConical, RefreshCw, ShieldCheck, Star, Stethoscope } from 'lucide-react';
import { BRAND, MarketingFooter, MarketingHeader, SectionHeading } from '@/components/marketing/SiteChrome';
import { TESTIMONIALS } from '@/lib/data/testimonials';

export const metadata: Metadata = {
    title: 'Testimonials | Uveraa',
    description:
        'What customers and a practising physician say about supplements built from blood work and signed off by a doctor, and why the process behind them holds up.',
};

const TRUST = [
    {
        icon: Droplet,
        title: 'Built on your blood work',
        body: 'Your plan starts from your blood markers and your questionnaire, not from a generic formula. A questionnaire alone is a guess.',
        href: '/about',
        link: 'How we build plans',
    },
    {
        icon: Stethoscope,
        title: 'A doctor signs off every plan',
        body: 'A doctor and a nutritionist read your markers and answers together and set each dose. No kit ships without a clinician\'s sign-off.',
        href: '/about',
        link: 'Meet the team',
    },
    {
        icon: RefreshCw,
        title: 'Refined every month',
        body: 'Your plan is checked each month and updated as you progress, rather than staying the same forever.',
        href: '/pricing',
        link: 'How it works',
    },
    {
        icon: FlaskConical,
        title: 'A lab you can check',
        body: 'Blood work is processed by Thyrocare, a NABL-accredited laboratory, from a home collection or a report you upload.',
        href: '/about',
        link: 'About our lab partner',
    },
] as const;

function Stars({ count, size = 16 }: { count: number; size?: number }) {
    return (
        <span className="flex gap-0.5" role="img" aria-label={`${count} out of 5 stars`}>
            {Array.from({ length: 5 }).map((_, i) => (
                <Star key={i} size={size} fill={i < count ? BRAND.orange : 'none'} stroke={i < count ? BRAND.orange : '#CFC7B8'} />
            ))}
        </span>
    );
}

export default function TestimonialsPage() {
    const featured = TESTIMONIALS.find((t) => t.name.startsWith('Dr.')) ?? TESTIMONIALS[0];
    const others = TESTIMONIALS.filter((t) => t !== featured);
    const average = (TESTIMONIALS.reduce((n, t) => n + t.stars, 0) / TESTIMONIALS.length).toFixed(1);

    return (
        <div className="min-h-screen bg-white" style={{ fontFamily: 'DM Sans, sans-serif', color: BRAND.ink2 }}>
            <MarketingHeader current="testimonials" />

            <main>
                {/* Hero */}
                <section style={{ background: BRAND.cream }}>
                    <div className="mx-auto max-w-[1120px] px-5 py-14 text-center sm:px-6 md:py-20">
                        <p
                            className="text-[11.5px] uppercase tracking-[0.14em]"
                            style={{ color: BRAND.orange, fontFamily: 'DM Mono, ui-monospace, monospace' }}
                        >
                            Testimonials
                        </p>
                        <h1
                            className="mx-auto mt-3 max-w-3xl text-[36px] leading-[1.08] sm:text-[52px]"
                            style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: BRAND.ink }}
                        >
                            People like you are{' '}
                            <em className="not-italic" style={{ color: BRAND.orange }}>
                                improving
                            </em>
                        </h1>
                        <p className="mx-auto mt-5 max-w-2xl text-[16.5px] leading-relaxed">
                            In their own words: what changed, how soon, and what made it stick. Read them alongside the
                            process behind them, so you can judge for yourself.
                        </p>
                        <div className="mx-auto mt-7 inline-flex items-center gap-3 rounded-full border bg-white px-5 py-3" style={{ borderColor: BRAND.hairline }}>
                            <Stars count={Math.round(Number(average))} size={18} />
                            <span className="text-[14.5px]">
                                <strong style={{ color: BRAND.ink }}>{average}</strong> from the {TESTIMONIALS.length} reviews below
                            </span>
                        </div>
                    </div>
                </section>

                {/* A physician's view */}
                <section className="mx-auto max-w-[1120px] px-5 py-14 sm:px-6 md:py-20">
                    <div className="rounded-3xl px-6 py-10 sm:px-12 sm:py-14" style={{ background: BRAND.ink }}>
                        <p
                            className="text-[11.5px] uppercase tracking-[0.14em]"
                            style={{ color: BRAND.orange, fontFamily: 'DM Mono, ui-monospace, monospace' }}
                        >
                            A physician&apos;s view
                        </p>
                        <blockquote
                            className="mt-4 max-w-3xl text-[24px] leading-snug text-white sm:text-[32px]"
                            style={{ fontFamily: 'DM Serif Display, Georgia, serif' }}
                        >
                            {featured.text}
                        </blockquote>
                        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
                            <Stars count={featured.stars} size={18} />
                            <p className="text-[14.5px] text-white/80">
                                <span className="font-semibold text-white">{featured.name}</span>
                                <span className="mx-2 text-white/40">·</span>
                                {featured.location}
                            </p>
                        </div>
                        <div className="mt-5 flex flex-wrap gap-2">
                            {featured.tags.map((tag) => (
                                <span key={tag} className="rounded-full border border-white/20 px-3 py-1 text-[12.5px] text-white/80">
                                    {tag}
                                </span>
                            ))}
                        </div>
                    </div>
                </section>

                {/* The rest */}
                <section className="mx-auto max-w-[1120px] px-5 sm:px-6">
                    <SectionHeading eyebrow="In their words" title="What changed for them" align="center" />
                    <div className="mt-10 grid gap-5 md:grid-cols-3">
                        {others.map((t) => (
                            <article
                                key={t.name}
                                className="flex flex-col rounded-3xl border-2 bg-white p-7"
                                style={{ borderColor: BRAND.orange }}
                            >
                                <Stars count={t.stars} />
                                <p className="mt-4 flex-1 text-[15px] leading-relaxed" style={{ color: BRAND.ink }}>
                                    {t.text}
                                </p>
                                <p className="mt-5 rounded-2xl px-4 py-3 text-[13.5px] leading-relaxed" style={{ background: BRAND.cream }}>
                                    <span className="font-semibold" style={{ color: BRAND.ink }}>
                                        What they reported:{' '}
                                    </span>
                                    {t.noticed}
                                </p>
                                <div className="mt-4 flex flex-wrap gap-1.5">
                                    {t.tags.map((tag) => (
                                        <span
                                            key={tag}
                                            className="rounded-full px-2.5 py-1 text-[12px] font-medium"
                                            style={{ background: '#FFEDE5', color: BRAND.orange }}
                                        >
                                            {tag}
                                        </span>
                                    ))}
                                </div>
                                <div className="mt-5 border-t pt-4" style={{ borderColor: BRAND.hairline }}>
                                    <p className="text-[14.5px] font-semibold" style={{ color: BRAND.ink }}>
                                        {t.name}
                                    </p>
                                    <p className="text-[13px]" style={{ color: BRAND.muted }}>
                                        {t.location}
                                    </p>
                                </div>
                            </article>
                        ))}
                    </div>
                </section>

                {/* Why believe it */}
                <section className="mx-auto max-w-[1120px] px-5 py-16 sm:px-6 md:py-24">
                    <SectionHeading
                        eyebrow="Why it holds up"
                        title="The process behind the reviews"
                        lead="Reviews tell you how it felt. This is how the plan behind them is made, so you can check it rather than take our word for it."
                        align="center"
                    />
                    <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {TRUST.map(({ icon: Icon, title, body, href, link }) => (
                            <article key={title} className="flex flex-col rounded-3xl border p-6" style={{ borderColor: BRAND.hairline, background: BRAND.cream }}>
                                <span className="flex size-11 items-center justify-center rounded-full" style={{ background: '#FFEDE5', color: BRAND.orange }}>
                                    <Icon size={20} />
                                </span>
                                <h3 className="mt-4 text-[17px] font-semibold" style={{ color: BRAND.ink }}>
                                    {title}
                                </h3>
                                <p className="mt-2 flex-1 text-[14px] leading-relaxed">{body}</p>
                                <Link href={href} className="mt-4 inline-flex items-center gap-1 text-[13.5px] font-semibold" style={{ color: BRAND.orange }}>
                                    {link}
                                    <ArrowRight size={14} />
                                </Link>
                            </article>
                        ))}
                    </div>
                </section>

                {/* Read this first */}
                <section className="mx-auto max-w-[820px] px-5 sm:px-6">
                    <div className="flex gap-4 rounded-3xl border p-6 sm:p-7" style={{ borderColor: BRAND.hairline }}>
                        <ShieldCheck className="mt-0.5 shrink-0" size={22} style={{ color: '#1B5E3F' }} />
                        <div>
                            <h3 className="text-[16.5px] font-semibold" style={{ color: BRAND.ink }}>
                                Worth keeping in mind
                            </h3>
                            <p className="mt-2 text-[14.5px] leading-relaxed">
                                These are individual experiences. Results vary with your starting point, your blood markers and
                                how consistently you take your sachets. Uveraa supplements are not intended to diagnose, treat,
                                cure or prevent any disease, and are not a substitute for medical advice from your own doctor.
                            </p>
                        </div>
                    </div>
                </section>

                {/* CTA */}
                <section className="mx-auto max-w-[1120px] px-5 py-14 sm:px-6 md:py-20">
                    <div className="rounded-3xl px-6 py-12 text-center sm:px-12" style={{ background: BRAND.orange }}>
                        <h2
                            className="mx-auto max-w-2xl text-[30px] leading-tight text-white sm:text-[42px]"
                            style={{ fontFamily: 'DM Serif Display, Georgia, serif' }}
                        >
                            See what your own blood says.
                        </h2>
                        <p className="mx-auto mt-3 max-w-md text-[15.5px] text-white/85">
                            Start with the assessment. It is free, and you only pay once you want your plan.
                        </p>
                        <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
                            <Link
                                href="/start"
                                className="inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-[15px] font-semibold"
                                style={{ color: BRAND.ink }}
                            >
                                Start my assessment
                                <ArrowRight size={16} />
                            </Link>
                            <Link href="/contact" className="text-[14.5px] font-semibold text-white underline underline-offset-4">
                                Share your own experience
                            </Link>
                        </div>
                    </div>
                </section>
            </main>

            <MarketingFooter />
        </div>
    );
}

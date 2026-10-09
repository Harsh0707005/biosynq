import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Clock, Droplet, FlaskConical, Microscope, RefreshCw, ShieldCheck, Stethoscope } from 'lucide-react';
import { BRAND, MarketingFooter, MarketingHeader, SectionHeading } from '@/components/marketing/SiteChrome';

export const metadata: Metadata = {
    title: 'About Uveraa | Supplements built on your blood work',
    description:
        'Uveraa runs blood work first, then builds a short supplement stack for your biology, signed off by a doctor. Meet the team and how we build real plans.',
};

const PRINCIPLES = [
    {
        icon: Droplet,
        title: 'Blood first',
        body: 'No plan without biomarkers. We read 74+ markers when we collect your blood. A questionnaire alone is a guess.',
    },
    {
        icon: FlaskConical,
        title: 'Precision dosing',
        body: 'Your iron dose is not my iron dose. Your biomarker levels set the exact milligrams.',
    },
    {
        icon: Stethoscope,
        title: 'Doctor reviewed',
        body: 'A clinician validates every plan before it ships. Your stack has a second set of eyes.',
    },
    {
        icon: RefreshCw,
        title: 'Adaptive protocol',
        body: 'Your plan evolves. Monthly check-ins, and a fresh blood test every few months. As you improve, we adjust.',
    },
    {
        icon: Clock,
        title: 'Timing matters',
        body: 'Iron on an empty stomach. Magnesium at night. Probiotics two hours apart from minerals. Each sachet is labelled for when to take it.',
    },
    {
        icon: ShieldCheck,
        title: 'Verified results',
        body: 'Repeat biomarkers show what changed. Numbers, not hope.',
    },
] as const;

const TEAM = [
    {
        initials: 'PS',
        photo: '/about/prateek-siyal.jpg',
        name: 'Prateek Siyal',
        role: 'Founder & CEO',
        bio: [
            'Before Uveraa, Prateek built and scaled PrettyKrafts, a direct-to-consumer beauty brand acquired by Mensa Brands in 2022. He has spent the last decade on one question: how to make health and wellness genuinely personal, not one-size-fits-all.',
            'He believes precision starts with data. Real health starts with understanding your biology, not guessing at it.',
        ],
    },
    {
        initials: 'MC',
        photo: '/about/megharaj-chandawat.jpg',
        name: 'Dr. Megharaj Chandawat',
        role: 'Doctor & Clinical Head',
        bio: [
            'MD Medicine. Reviews and signs off every Uveraa formulation, and no kit ships without it. His mandate: every recommendation is backed by blood work and clinical science, not guesswork.',
        ],
    },
    {
        initials: 'AK',
        photo: '/about/ayushi-kothari.jpg',
        name: 'Ayushi Kothari',
        role: 'Chief Operating Officer',
        bio: [
            'Builds the operating system that turns data into delivered kits, from logistics to customer journeys. Her obsession is zero defects in execution, because clinical precision means little if the kit arrives late or packed wrong.',
        ],
    },
] as const;

export default function AboutPage() {
    return (
        <div className="min-h-screen bg-white" style={{ fontFamily: 'DM Sans, sans-serif', color: BRAND.ink2 }}>
            <MarketingHeader current="about" />

            <main>
                {/* Hero */}
                <section style={{ background: BRAND.cream }}>
                    <div className="mx-auto grid max-w-[1120px] items-center gap-10 px-5 py-14 sm:px-6 md:grid-cols-[1.1fr_0.9fr] md:py-20">
                        <div>
                            <p
                                className="text-[11.5px] uppercase tracking-[0.14em]"
                                style={{ color: BRAND.orange, fontFamily: 'DM Mono, ui-monospace, monospace' }}
                            >
                                About Uveraa
                            </p>
                            <h1
                                className="mt-3 text-[36px] leading-[1.08] sm:text-[52px]"
                                style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: BRAND.ink }}
                            >
                                Your supplement stack should be{' '}
                                <em className="not-italic" style={{ color: BRAND.orange }}>
                                    as unique as your blood.
                                </em>
                            </h1>
                            <p className="mt-5 max-w-xl text-[16.5px] leading-relaxed">
                                Generic supplements are educated guesses. A stack built from your blood biomarkers is the
                                difference between hoping it works and knowing why it should.
                            </p>
                            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                                <Link
                                    href="/start"
                                    className="inline-flex items-center justify-center gap-2 rounded-full px-6 py-3.5 text-[15px] font-semibold text-white"
                                    style={{ background: BRAND.orange }}
                                >
                                    Start my assessment
                                    <ArrowRight size={16} />
                                </Link>
                                <Link
                                    href="/pricing"
                                    className="inline-flex items-center justify-center rounded-full border px-6 py-3.5 text-[15px] font-semibold"
                                    style={{ borderColor: BRAND.hairline, color: BRAND.ink, background: '#fff' }}
                                >
                                    See pricing
                                </Link>
                            </div>
                        </div>
                        <div className="relative aspect-[602/438] overflow-hidden rounded-3xl border" style={{ borderColor: BRAND.hairline }}>
                            <Image
                                src="/about/hero-pattern.jpg"
                                alt="Uveraa sachets, one for each time of day, beside a personalised welcome pouch"
                                fill
                                sizes="(min-width: 768px) 460px, 100vw"
                                className="object-cover"
                                priority
                            />
                        </div>
                    </div>
                </section>

                {/* Mission */}
                <section className="mx-auto max-w-[1120px] px-5 py-14 sm:px-6 md:py-20">
                    <div className="rounded-3xl px-6 py-10 text-center sm:px-12 sm:py-14" style={{ background: BRAND.ink }}>
                        <p
                            className="text-[11.5px] uppercase tracking-[0.14em]"
                            style={{ color: BRAND.orange, fontFamily: 'DM Mono, ui-monospace, monospace' }}
                        >
                            Our mission
                        </p>
                        <p
                            className="mx-auto mt-3 max-w-3xl text-[28px] leading-snug text-white sm:text-[40px]"
                            style={{ fontFamily: 'DM Serif Display, Georgia, serif' }}
                        >
                            Nutrition that evolves with your biology.
                        </p>
                        <p className="mx-auto mt-5 max-w-2xl text-[15.5px] leading-relaxed text-white/70">
                            We set out to give supplement therapy the same clinical rigour as pharmaceuticals: blood work
                            first, then formulation. No guessing.
                        </p>
                    </div>
                </section>

                {/* Origin */}
                <section className="mx-auto grid max-w-[1120px] gap-10 px-5 sm:px-6 md:grid-cols-[0.8fr_1.2fr]">
                    <SectionHeading eyebrow="Where it started" title="It started with a problem" />
                    <div className="space-y-4 text-[15.5px] leading-relaxed">
                        <p>
                            In 2023, Prateek Siyal looked at the supplement market and saw something broken: millions of
                            people taking vitamins they did not actually need.
                        </p>
                        <p>
                            87% quit within 30 days. Not because supplements do not work, but because most people are
                            taking the wrong ones. A generic multivitamin addresses nothing in particular.
                        </p>
                        <p className="border-l-2 pl-4 italic" style={{ borderColor: BRAND.orange, color: BRAND.ink }}>
                            What if we ran blood work first, found the real deficiencies, then built a stack of four to
                            seven supplements matched to that person&apos;s biology?
                        </p>
                        <p className="font-semibold" style={{ color: BRAND.orange }}>
                            That question became Uveraa.
                        </p>
                    </div>
                </section>

                {/* Team: a heading tile and three people, photos kept modest beside their words */}
                <section className="mx-auto max-w-[1120px] px-5 py-14 sm:px-6 md:py-20">
                    <div className="grid gap-4 md:grid-cols-2">
                        <div
                            className="flex flex-col justify-center rounded-3xl px-7 py-10 sm:px-10"
                            style={{ background: BRAND.cream2 }}
                        >
                            <p
                                className="text-[11.5px] uppercase tracking-[0.14em]"
                                style={{ color: BRAND.orange, fontFamily: 'DM Mono, ui-monospace, monospace' }}
                            >
                                The people
                            </p>
                            <h2
                                className="mt-3 text-[36px] leading-[1.08] sm:text-[48px]"
                                style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: BRAND.ink }}
                            >
                                Meet the team behind every kit
                            </h2>
                        </div>

                        {TEAM.map((p) => (
                            <article
                                key={p.name}
                                className="grid grid-cols-[88px_1fr] items-start gap-x-4 gap-y-3 rounded-3xl border p-5 sm:grid-cols-[168px_1fr] sm:gap-x-6 sm:p-6"
                                style={{ borderColor: BRAND.hairline, background: BRAND.cream }}
                            >
                                <div
                                    className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl sm:row-span-2"
                                    style={{ background: p.photo ? BRAND.cream2 : BRAND.orange }}
                                >
                                    {p.photo ? (
                                        <Image
                                            src={p.photo}
                                            alt={`${p.name}, ${p.role}`}
                                            fill
                                            sizes="(min-width: 640px) 168px, 88px"
                                            className="object-cover object-top"
                                        />
                                    ) : (
                                        <span
                                            className="absolute inset-0 flex items-center justify-center text-[34px] text-white sm:text-[48px]"
                                            style={{ fontFamily: 'DM Serif Display, Georgia, serif' }}
                                            aria-hidden
                                        >
                                            {p.initials}
                                        </span>
                                    )}
                                </div>
                                <div className="self-end sm:self-start">
                                    <h3 className="text-[19px] leading-tight sm:text-[22px]" style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: BRAND.ink }}>
                                        {p.name}
                                    </h3>
                                    <p className="mt-1 text-[13.5px] font-semibold sm:text-[14.5px]" style={{ color: BRAND.orange }}>
                                        {p.role}
                                    </p>
                                </div>
                                <div className="col-span-2 space-y-2.5 text-[14px] leading-relaxed sm:col-span-1 sm:text-[14.5px]">
                                    {p.bio.map((para) => (
                                        <p key={para.slice(0, 24)}>{para}</p>
                                    ))}
                                </div>
                            </article>
                        ))}
                    </div>
                </section>

                {/* Lab partner */}
                <section className="mx-auto mt-14 max-w-[1120px] px-5 sm:px-6 md:mt-20">
                    <div
                        className="rounded-3xl px-6 py-10 sm:px-12 sm:py-14"
                        style={{ background: 'linear-gradient(135deg, #FFF5F0 0%, #FFE8E0 100%)' }}
                    >
                        <SectionHeading eyebrow="Backed by trust" title="Blood work you can rely on" align="center" />
                        <p className="mx-auto mt-4 max-w-2xl text-center text-[15.5px] leading-relaxed">
                            Uveraa&apos;s blood work is powered by Thyrocare, one of India&apos;s leading diagnostic
                            laboratories. Every sample is processed with the same clinical rigour, and your results feed
                            straight into your plan.
                        </p>

                        <div
                            className="mx-auto mt-8 flex max-w-2xl flex-col items-center gap-5 rounded-2xl border-2 bg-white p-6 text-center shadow-sm sm:flex-row sm:p-7 sm:text-left"
                            style={{ borderColor: BRAND.orange }}
                        >
                            <span
                                className="flex size-14 shrink-0 items-center justify-center rounded-full text-white"
                                style={{ background: BRAND.orange }}
                            >
                                <Microscope size={26} />
                            </span>
                            <div>
                                <p className="text-[11.5px] uppercase tracking-[0.14em]" style={{ color: BRAND.orange, fontFamily: 'DM Mono, ui-monospace, monospace' }}>
                                    Our lab partner
                                </p>
                                <h3 className="mt-1 text-[24px] leading-tight" style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: BRAND.ink }}>
                                    Thyrocare
                                </h3>
                                <p className="mt-1.5 text-[14.5px] leading-relaxed">
                                    A phlebotomist collects your sample at home, and Thyrocare&apos;s NABL-accredited
                                    laboratory does the testing. It is the foundation of Uveraa&apos;s data-driven precision.
                                </p>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Principles */}
                <section className="mx-auto max-w-[1120px] px-5 py-14 sm:px-6 md:py-20">
                    <SectionHeading
                        eyebrow="How we work"
                        title={
                            <>
                                How we build{' '}
                                <em className="not-italic" style={{ color: BRAND.orange }}>
                                    real plans
                                </em>
                            </>
                        }
                        align="center"
                    />
                    <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {PRINCIPLES.map(({ icon: Icon, title, body }, i) => (
                            <article
                                key={title}
                                className="rounded-3xl border bg-white p-6"
                                style={{ borderColor: BRAND.hairline }}
                            >
                                <div className="flex items-center justify-between">
                                    <span
                                        className="flex size-11 items-center justify-center rounded-full"
                                        style={{ background: '#FFEDE5', color: BRAND.orange }}
                                    >
                                        <Icon size={20} />
                                    </span>
                                    <span className="text-[12px]" style={{ color: BRAND.muted, fontFamily: 'DM Mono, monospace' }}>
                                        {String(i + 1).padStart(2, '0')}
                                    </span>
                                </div>
                                <h3 className="mt-4 text-[18px] font-semibold" style={{ color: BRAND.ink }}>
                                    {title}
                                </h3>
                                <p className="mt-2 text-[14.5px] leading-relaxed">{body}</p>
                            </article>
                        ))}
                    </div>
                </section>

                {/* CTA */}
                <section className="mx-auto max-w-[1120px] px-5 py-14 sm:px-6 md:py-20">
                    <div className="rounded-3xl px-6 py-12 text-center sm:px-12" style={{ background: BRAND.orange }}>
                        <h2
                            className="mx-auto max-w-2xl text-[30px] leading-tight text-white sm:text-[42px]"
                            style={{ fontFamily: 'DM Serif Display, Georgia, serif' }}
                        >
                            Stop guessing what your body needs.
                        </h2>
                        <p className="mx-auto mt-3 max-w-md text-[15.5px] text-white/85">
                            Start with blood work. Get clarity. Take what actually works.
                        </p>
                        <Link
                            href="/start"
                            className="mt-7 inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-[15px] font-semibold"
                            style={{ color: BRAND.ink }}
                        >
                            Get started today
                            <ArrowRight size={16} />
                        </Link>
                    </div>
                </section>
            </main>

            <MarketingFooter />
        </div>
    );
}

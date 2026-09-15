'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    Activity,
    ArrowRight,
    BadgeCheck,
    CalendarDays,
    Check,
    ChevronDown,
    ClipboardCheck,
    Droplet,
    Droplets,
    FlaskConical,
    Globe,
    Info,
    Lock,
    Microscope,
    PackageCheck,
    Play,
    ShieldCheck,
    Sparkles,
    Star,
    Stethoscope,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import LoginModal from '@/components/LoginModal';
import {
    PLAN_PACKAGE_LIST_PRICE_INR,
    PLAN_PACKAGE_PRICE_INR,
    PLAN_THYROCARE_LIST_PRICE_INR,
    type PlanBloodOption,
    formatInr,
    resolvePlanCheckoutAmount,
} from '@/lib/plan/pricing';
import {
    PLACEHOLDER_PROVISIONAL,
    type ProvisionalReport,
} from '@/lib/plan/provisionalScores';
import { PlanCheckoutButton } from '@/components/plan/PlanCheckoutButton';
import {
    COMPARE_ROWS,
    FAQS,
    FOUNDER_POINTS,
    GALLERY,
    HOW_STEPS,
    INCLUDED,
    PLAN_ASSETS,
    REVIEWS,
    TEAM,
    TEAM_GUARANTEES,
    TIMING_SLOTS,
} from '@/components/plan/planContent';

function firstNameFrom(name?: string | null): string {
    const part = (name || '').trim().split(/\s+/)[0];
    return part || 'there';
}

function Stars({ count = 5, filled = 5, className = 'size-3.5' }: { count?: number; filled?: number; className?: string }) {
    return (
        <span className="flex items-center gap-0.5" aria-hidden="true">
            {Array.from({ length: count }).map((_, i) => (
                <Star
                    key={i}
                    className={`${className} ${i < filled ? 'fill-primary text-primary' : 'text-cream-2'}`}
                    strokeWidth={1.5}
                />
            ))}
        </span>
    );
}

function ReviewsPill({ dark = false }: { dark?: boolean }) {
    return (
        <a
            href="#reviews"
            className={
                dark
                    ? 'group inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12.5px] transition-all hover:-translate-y-0.5 hover:shadow-sm active:translate-y-0 border-cream/25 bg-cream/10 text-cream/85 hover:border-cream/50'
                    : 'group inline-flex items-center gap-2 rounded-full border border-hairline bg-cream px-3 py-1.5 text-[12.5px] text-ink-2 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm active:translate-y-0'
            }
            aria-label="Rated 4.8 out of 5 from 312 verified customers. Read the reviews."
        >
            <Stars />
            <span className="lab font-medium">4.8</span>
            <span className="underline decoration-dotted underline-offset-2 opacity-90 group-hover:opacity-100">
                312 reviews
            </span>
        </a>
    );
}

function NoGuessworkStrip() {
    const stages = [
        { Icon: Droplets, label: 'Blood panel', delay: '0s' },
        { Icon: Activity, label: 'Markers read', delay: '0.65s' },
        { Icon: PackageCheck, label: 'Daily sachet filled', delay: '1.3s' },
    ] as const;
    return (
        <div className="mt-5 rounded-2xl bg-cream px-4 py-4 sm:px-6" aria-label="Blood panel to personalized sachet process">
            <p className="text-[14px] font-semibold text-ink">No guesswork</p>
            <ol className="mt-3 grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2">
                {stages.map(({ Icon, label, delay }, i) => (
                    <li key={label} className="contents">
                        <div
                            className="no-guesswork-stage flex min-w-0 flex-col items-center gap-2 text-center"
                            style={{ animationDelay: delay }}
                        >
                            <span className="flex size-10 items-center justify-center rounded-full border border-clinical/20 bg-paper text-clinical">
                                <Icon className="size-4" />
                            </span>
                            <span className="text-[11px] leading-tight text-ink-2 sm:text-[13px]">{label}</span>
                        </div>
                        {i < stages.length - 1 ? (
                            <span className="no-guesswork-line h-px w-5 bg-clinical/35 sm:w-12" aria-hidden="true" />
                        ) : null}
                    </li>
                ))}
            </ol>
        </div>
    );
}

function ScoreRing({ score }: { score: number }) {
    const r = 78;
    const c = 2 * Math.PI * r;
    const offset = c * (1 - Math.min(100, Math.max(0, score)) / 100);
    return (
        <div className="relative size-[196px]">
            <svg viewBox="0 0 200 200" className="size-full -rotate-90" aria-hidden="true">
                <circle cx="100" cy="100" r={r} fill="none" stroke="var(--color-hairline)" strokeWidth="10" />
                <circle
                    cx="100"
                    cy="100"
                    r={r}
                    fill="none"
                    stroke="var(--color-primary)"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={c}
                    strokeDashoffset={offset}
                />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="lab text-[44px] leading-none text-ink">{score}</span>
                <span className="lab mt-1 text-[12px] text-muted-foreground">/ 100</span>
            </div>
        </div>
    );
}

export default function PlanPage() {
    const { user, loading: authLoading } = useAuth();
    const [report, setReport] = useState<ProvisionalReport>(PLACEHOLDER_PROVISIONAL);
    /**
     * The report starts as PLACEHOLDER_PROVISIONAL, a fixed "49 / 100, Needs attention" sample.
     * Its numbers must never be shown as the person's own result: not while the real report is
     * loading, and not when it comes back as a placeholder because too few answers were saved.
     */
    const [fetchedReportState, setReportState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
    // A logged-out visitor has no saved answers to score, so there is nothing to wait for.
    const reportState = !authLoading && !user ? 'unavailable' : fetchedReportState;
    const [apiFirstName, setApiFirstName] = useState<string | null>(null);
    const [bloodOption, setBloodOption] = useState<PlanBloodOption>('thyrocare');
    const [collectionWindow, setCollectionWindow] = useState<'7–9 AM' | '9–11 AM'>('7–9 AM');
    const [galleryIdx, setGalleryIdx] = useState(0);
    const [openFaq, setOpenFaq] = useState<number | null>(null);
    const [loginOpen, setLoginOpen] = useState(false);

    const firstName = apiFirstName || firstNameFrom(user?.name);
    const { totalAmount } = useMemo(
        () => resolvePlanCheckoutAmount(bloodOption),
        [bloodOption],
    );

    useEffect(() => {
        if (authLoading || !user) return;
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch('/api/plan/provisional');
                if (!res.ok) {
                    if (!cancelled) setReportState('unavailable');
                    return;
                }
                const data = await res.json();
                if (cancelled) return;
                if (data.firstName) setApiFirstName(data.firstName);
                const isPlaceholder = Boolean(data.isPlaceholder);
                setReport({
                    overallScore: data.overallScore,
                    label: data.label,
                    deficiencySignals: data.deficiencySignals,
                    highPriority: data.highPriority,
                    domains: data.domains,
                    isPlaceholder,
                });
                setReportState(isPlaceholder ? 'unavailable' : 'ready');
            } catch {
                if (!cancelled) setReportState('unavailable');
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [user, authLoading]);

    const scrollToKit = () => {
        document.getElementById('kit')?.scrollIntoView({ behavior: 'smooth' });
    };

    const needLogin = () => {
        setLoginOpen(true);
    };

    const ctaClass =
        'group inline-flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3.5 text-[16px] font-medium text-primary-foreground transition-transform hover:-translate-y-0.5 hover:bg-primary-hover active:translate-y-0 tap disabled:opacity-50';

    const kitCtaClass =
        'inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground shadow group mt-4 h-auto w-full rounded-full px-6 py-4 text-[16px] transition-transform hover:-translate-y-0.5 hover:bg-primary-hover active:translate-y-0 tap';

    return (
        <div className="plan-v2 bg-paper">
            <div aria-hidden="true" className="fixed inset-x-0 top-[var(--dev-banner-h)] z-[60] h-[3px] origin-left bg-primary" />

            <header className="fixed inset-x-0 top-[calc(var(--dev-banner-h)_+_3px)] z-50 border-b border-transparent bg-paper/90 backdrop-blur-sm transition-colors duration-300">
                <nav aria-label="Primary" className="mx-auto flex max-w-[1120px] items-center gap-4 px-6 py-3">
                    <a href="#report" className="flex items-center gap-2 tap">
                        <span className="sr-only">Uveraa home</span>
                        <span className="text-[20px] font-medium lowercase tracking-[-0.03em] text-ink">uveraa</span>
                    </a>
                    <p className="mx-auto hidden text-[13px] text-muted-foreground md:block">
                        Your supplement package + kit
                    </p>
                    <button
                        type="button"
                        onClick={scrollToKit}
                        className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2.5 text-[13.5px] font-medium text-cream transition-colors hover:bg-ink-2 md:ml-0 tap"
                    >
                        Get my package
                        <ArrowRight className="size-3.5" />
                    </button>
                </nav>
                <div className="border-y border-hairline bg-cream-2/70">
                    <ul className="mx-auto flex max-w-[1120px] items-center justify-start gap-5 overflow-x-auto px-6 py-1.5 text-[12px] text-ink-2 sm:justify-center sm:gap-7">
                        <li className="flex shrink-0 items-center gap-1.5">
                            <ShieldCheck className="size-3.5 text-clinical" strokeWidth={1.5} />
                            GMP
                        </li>
                        <li className="flex shrink-0 items-center gap-1.5">
                            <BadgeCheck className="size-3.5 text-clinical" strokeWidth={1.5} />
                            FSSAI
                        </li>
                        <li className="flex shrink-0 items-center gap-1.5">
                            <Stethoscope className="size-3.5 text-clinical" strokeWidth={1.5} />
                            Doctor-reviewed
                        </li>
                        <li className="flex shrink-0 items-center gap-1.5">
                            <FlaskConical className="size-3.5 text-clinical" strokeWidth={1.5} />
                            Thyrocare partner
                        </li>
                    </ul>
                </div>
            </header>

            <main className="pb-32 pt-[104px]">
                {/* Report hero */}
                <section id="report" className="mx-auto max-w-[1120px] scroll-mt-[calc(var(--dev-banner-h)_+_132px)] px-6 pb-10 pt-6 sm:pb-14 sm:pt-12">
                    <div className="max-w-3xl">
                        <p className="eyebrow">Provisional report · not a diagnosis</p>
                        <h1 className="mt-3 text-[34px] leading-[1.05] sm:text-[52px]">
                            {firstName}, meet the supplement kit built for your deficiencies.
                        </h1>
                        <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-ink-2">
                            This reads the signals in your answers. Blood work confirms them, then a doctor sets the
                            exact dose.
                        </p>
                    </div>

                    <div className="mt-8 grid gap-6 lg:grid-cols-[auto_1fr] lg:items-center lg:gap-12">
                        <div className="surface flex justify-center p-6">
                            {reportState === 'ready' ? (
                                <div className="flex flex-col items-center">
                                    <ScoreRing score={report.overallScore} />
                                    <p className="sr-only">
                                        Provisional body score {report.overallScore} out of 100. {report.label}.
                                    </p>
                                    <p className="mt-4 text-[13px] text-muted-foreground">Provisional body score</p>
                                    <p className="mt-1 rounded-full bg-primary/10 px-3 py-1 text-[13.5px] font-medium text-primary-hover">
                                        {report.label}
                                    </p>
                                </div>
                            ) : reportState === 'loading' ? (
                                <div className="flex flex-col items-center" aria-busy="true">
                                    <div className="size-[196px] animate-pulse rounded-full border-[10px] border-hairline" />
                                    <p className="mt-4 text-[13px] text-muted-foreground">Reading your answers…</p>
                                </div>
                            ) : (
                                <div className="flex max-w-[220px] flex-col items-center text-center">
                                    <div className="flex size-[196px] items-center justify-center rounded-full border-[10px] border-hairline">
                                        <span className="lab text-[13px] text-muted-foreground">— / 100</span>
                                    </div>
                                    {user ? (
                                        <>
                                            <p className="mt-4 text-[13.5px] text-ink-2">
                                                We don&apos;t have enough of your answers to score yet.
                                            </p>
                                            <Link
                                                href="/quiz"
                                                className="mt-2 text-[13.5px] font-medium text-primary-hover underline underline-offset-4"
                                            >
                                                Finish your answers
                                            </Link>
                                        </>
                                    ) : (
                                        <>
                                            <p className="mt-4 text-[13.5px] text-ink-2">
                                                Your score is saved to your account.
                                            </p>
                                            <button
                                                type="button"
                                                onClick={needLogin}
                                                className="mt-2 text-[13.5px] font-medium text-primary-hover underline underline-offset-4"
                                            >
                                                Log in to see it
                                            </button>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>

                        <div>
                            <ul className="flex flex-wrap gap-x-8 gap-y-4">
                                <li>
                                    <p className="lab text-[30px] leading-none text-ink">{reportState === 'ready' ? report.deficiencySignals : '—'}</p>
                                    <p className="mt-1.5 flex items-center gap-1 text-[13px] text-muted-foreground">
                                        Deficiency signals
                                        <span className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground">
                                            <Info className="size-3.5" />
                                        </span>
                                    </p>
                                </li>
                                <li>
                                    <p className="lab text-[30px] leading-none text-ink">{reportState === 'ready' ? report.highPriority : '—'}</p>
                                    <p className="mt-1.5 flex items-center gap-1 text-[13px] text-muted-foreground">
                                        High priority
                                        <span className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground">
                                            <Info className="size-3.5" />
                                        </span>
                                    </p>
                                </li>
                            </ul>

                            <div className="surface mt-5 p-5">
                                <div className="flex items-baseline justify-between gap-3">
                                    <h2 className="text-[19px]">How your domains read today</h2>
                                </div>
                                <ul className={`mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2 ${reportState === 'ready' ? '' : 'opacity-40'}`}>
                                    {(reportState === 'ready'
                                        ? report.domains
                                        : report.domains.map((d) => ({ ...d, score: 0, band: '—' as typeof d.band }))
                                    ).map((d) => (
                                        <li key={d.key} className="space-y-1.5">
                                            <div className="flex items-baseline justify-between gap-3">
                                                <span className="text-[14.5px] text-ink">{d.label}</span>
                                                <span
                                                    className={
                                                        d.band === 'Low'
                                                            ? 'text-[12.5px] text-primary-hover'
                                                            : 'text-[12.5px] text-muted-foreground'
                                                    }
                                                >
                                                    {d.band}
                                                </span>
                                            </div>
                                            <div
                                                className="h-1.5 w-full overflow-hidden rounded-full bg-cream-2"
                                                role="meter"
                                                aria-valuenow={d.score}
                                                aria-valuemin={0}
                                                aria-valuemax={100}
                                                aria-label={`${d.label}: ${d.band}, ${d.score} out of 100`}
                                            >
                                                <div
                                                    className={`h-full rounded-full ${d.band === 'Low' ? 'bg-primary' : 'bg-clinical'}`}
                                                    style={{ width: `${d.score}%` }}
                                                />
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                                <p className="mt-4 flex items-center gap-1.5 text-[12.5px] text-blood">
                                    <Droplet className="size-3.5" />
                                    Dosage stays locked until your blood work is read.
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="mt-8">
                        <div className="flex flex-wrap items-center gap-3">
                            <button type="button" onClick={scrollToKit} className={ctaClass}>
                                Get my package
                                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                            </button>
                            <ReviewsPill />
                        </div>
                        <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                            <Lock className="size-3.5" />
                            Saved for 7 days · private to you
                        </p>
                    </div>
                </section>

                <div className="mx-auto max-w-[1120px] px-6">
                    <div className="surface flex flex-col items-center gap-3 px-5 py-4">
                        <ul className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[12.5px] text-ink-2">
                            <li className="flex items-center gap-1.5">
                                <ShieldCheck className="size-3.5 text-clinical" strokeWidth={1.5} />
                                GMP certified
                            </li>
                            <li className="flex items-center gap-1.5">
                                <BadgeCheck className="size-3.5 text-clinical" strokeWidth={1.5} />
                                FSSAI approved
                            </li>
                            <li className="flex items-center gap-1.5">
                                <Globe className="size-3.5 text-clinical" strokeWidth={1.5} />
                                WHO guidelines
                            </li>
                            <li className="flex items-center gap-1.5">
                                <FlaskConical className="size-3.5 text-clinical" strokeWidth={1.5} />
                                Third-party tested
                            </li>
                            <li className="flex items-center gap-1.5">
                                <ClipboardCheck className="size-3.5 text-clinical" strokeWidth={1.5} />
                                Doctor reviewed
                            </li>
                            <li className="flex items-center gap-1.5">
                                <Microscope className="size-3.5 text-clinical" strokeWidth={1.5} />
                                Thyrocare partner
                            </li>
                        </ul>
                    </div>
                </div>

                {/* How it works */}
                <section id="how" className="mx-auto max-w-[1120px] scroll-mt-[calc(var(--dev-banner-h)_+_132px)] px-6 py-10 sm:py-14">
                    <div className="max-w-2xl">
                        <p className="eyebrow">How it works</p>
                        <h2 className="mt-2 text-[26px] sm:text-[34px]">Three steps, no guesswork</h2>
                    </div>
                    <ol className="-mx-6 mt-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-6 pb-2 [scrollbar-width:none] md:mx-0 md:mt-6 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0 md:pb-0">
                        {HOW_STEPS.map((s) => (
                            <li
                                key={s.n}
                                className="surface flex h-auto w-[78%] shrink-0 snap-start flex-col gap-1.5 p-4 transition-transform duration-200 hover:-translate-y-0.5 md:w-auto md:gap-2 md:p-5"
                            >
                                <span className="lab text-[13px] text-primary">{s.n}</span>
                                <h3 className="text-[17px] leading-snug md:text-[19px]">{s.title}</h3>
                                <p className="text-[13.5px] leading-relaxed text-ink-2 md:text-[14px]">{s.body}</p>
                            </li>
                        ))}
                    </ol>
                    <p className="mt-1 text-[12px] text-muted-foreground md:hidden">Swipe for all three steps</p>
                    <NoGuessworkStrip />
                    <div className="mt-4 overflow-hidden rounded-2xl border border-hairline md:mt-5">
                        <img
                            src={PLAN_ASSETS.howBanner}
                            alt="A man sitting calmly at a wooden table in a sunlit home with a glass of water and a notebook"
                            loading="lazy"
                            width={1600}
                            height={900}
                            className="h-[104px] w-full object-cover sm:h-[260px]"
                        />
                    </div>
                    <p className="mt-3 text-[13px] leading-relaxed text-ink-2 md:mt-4 md:text-[14px]">
                        If a doctor decides you don&apos;t need supplementation yet, the package portion is refunded to
                        your original payment method within 7 working days.
                    </p>
                </section>

                {/* Demo */}
                <section id="demo" className="mx-auto max-w-[1120px] scroll-mt-[calc(var(--dev-banner-h)_+_132px)] px-6 pb-4">
                    <div className="grid items-center gap-6 md:grid-cols-[0.9fr_1.1fr]">
                        <div>
                            <p className="eyebrow">See it in your hands</p>
                            <h2 className="mt-2 text-[26px] sm:text-[34px]">One pouch a day. That&apos;s the whole ritual.</h2>
                            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ink-2">
                                A 60-second look at how the kit arrives, how the sachets are labelled, and what a normal
                                day looks like once your package arrives.
                            </p>
                        </div>
                        <div className="group relative block h-auto w-full overflow-hidden rounded-2xl border border-hairline bg-cream">
                            <img
                                src={PLAN_ASSETS.boxOpen}
                                alt="Uveraa kit open, showing personalized daily sachets inside the lid"
                                loading="lazy"
                                className="aspect-video w-full object-contain p-6"
                            />
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                                <span className="flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_12px_36px_-16px_rgba(25,21,16,0.8)]">
                                    <Play className="size-6" />
                                </span>
                            </span>
                        </div>
                    </div>
                </section>

                {/* Kit + sticky purchase */}
                <section id="kit" className="mx-auto max-w-[1120px] scroll-mt-[calc(var(--dev-banner-h)_+_132px)] px-6 py-10 sm:py-14">
                    <div className="grid gap-8 lg:grid-cols-2 lg:items-start lg:gap-12">
                        <div>
                            <div className="flex items-start gap-3 sm:block">
                                <div className="relative min-w-0 flex-1 overflow-hidden rounded-2xl border border-hairline bg-cream">
                                    <img
                                        src={GALLERY[galleryIdx].src}
                                        alt={GALLERY[galleryIdx].alt}
                                        loading="lazy"
                                        className="aspect-[4/3] w-full object-contain p-4 sm:aspect-square sm:p-6"
                                    />
                                </div>
                                <ul
                                    className="flex w-[64px] shrink-0 flex-col gap-2 sm:mt-3 sm:grid sm:w-auto sm:grid-cols-3 sm:gap-3"
                                    role="tablist"
                                    aria-label="Product gallery views"
                                >
                                    {GALLERY.map((g, i) => (
                                        <li key={g.src} role="presentation">
                                            <button
                                                type="button"
                                                role="tab"
                                                aria-selected={galleryIdx === i}
                                                aria-label={g.label}
                                                onClick={() => setGalleryIdx(i)}
                                                className={`h-auto w-full overflow-hidden rounded-xl border p-0 transition-colors tap ${
                                                    galleryIdx === i
                                                        ? 'border-primary bg-primary/8'
                                                        : 'border-hairline bg-paper hover:bg-cream-2'
                                                }`}
                                            >
                                                <img
                                                    src={g.src}
                                                    alt=""
                                                    loading="lazy"
                                                    className="aspect-square w-full object-contain p-1.5 sm:p-2"
                                                />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <div className="mt-4 overflow-hidden rounded-2xl border border-hairline">
                                <img
                                    src={PLAN_ASSETS.onePouch}
                                    alt="A single sachet and a glass of water on a linen table, beside a cluster of six supplement bottles"
                                    loading="lazy"
                                    width={1400}
                                    height={1050}
                                    className="h-[160px] w-full object-cover"
                                />
                                <p className="bg-paper px-4 py-3 text-[13.5px] text-ink-2">
                                    One pouch a day — not six bottles on the shelf.
                                </p>
                            </div>
                        </div>

                        <div className="surface p-6 lg:sticky lg:top-[calc(var(--dev-banner-h)_+_132px)]">
                            <p className="eyebrow">Your supplement package + kit</p>
                            <h3 className="mt-2 text-[26px] sm:text-[30px]">Your 30-day personalized supplement kit</h3>
                            <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
                                One pouch a day, {firstName} — the right nutrients, the right dose, the right moment.
                            </p>
                            <div className="mt-5 flex flex-wrap items-baseline gap-3">
                                <span className="lab text-[15px] text-muted-foreground line-through">
                                    {formatInr(PLAN_PACKAGE_LIST_PRICE_INR)}
                                </span>
                                <span className="lab text-[36px] leading-none text-clinical">
                                    {formatInr(PLAN_PACKAGE_PRICE_INR)}
                                </span>
                                <span className="text-[12px] text-muted-foreground">introductory price</span>
                            </div>
                            <p className="mt-2 text-[13px] leading-relaxed text-ink-2">
                                Whatever your blood work calls for — four actives or eight — the price stays{' '}
                                {formatInr(PLAN_PACKAGE_PRICE_INR)}.
                            </p>
                            <div className="mt-5 flex flex-wrap gap-2">
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[12.5px] font-medium text-primary-hover">
                                    <Sparkles className="size-3" />
                                    Signature feature
                                </span>
                                <span className="rounded-full bg-clinical/10 px-3 py-1 text-[12.5px] font-medium text-clinical">
                                    1 pouch, not 6 bottles
                                </span>
                            </div>
                            <p className="mt-4 text-[14.5px] leading-relaxed text-ink">
                                Every sachet is printed with {firstName}&apos;s name and the day number, so the streak is
                                impossible to lose.
                            </p>
                            <ul className="mt-3 grid grid-cols-3 gap-1.5">
                                {TIMING_SLOTS.map((t) => (
                                    <li
                                        key={t}
                                        className="rounded-lg border border-hairline bg-cream px-2 py-1.5 text-center text-[11px] leading-tight text-ink-2"
                                    >
                                        {t}
                                    </li>
                                ))}
                            </ul>
                            <h4 className="mt-6 text-[15px]">What&apos;s included</h4>
                            <ul className="mt-3 flex flex-wrap gap-2">
                                {INCLUDED.map((item) => (
                                    <li
                                        key={item}
                                        className="inline-flex items-center gap-1.5 rounded-full bg-clinical/8 px-3 py-1.5 text-[13px] text-ink"
                                    >
                                        <Check className="size-3.5 shrink-0 text-clinical" />
                                        {item}
                                    </li>
                                ))}
                            </ul>

                            <fieldset className="mt-6 border-t border-hairline pt-5">
                                <legend className="text-[17px] font-semibold text-ink">How we read your body</legend>
                                <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
                                    Choose one. Your markers are required before your sachets are made.
                                </p>
                                <div className="mt-3 space-y-2.5">
                                    <label
                                        className={`block cursor-pointer rounded-xl border p-3.5 ${
                                            bloodOption === 'thyrocare'
                                                ? 'border-clinical bg-clinical/6'
                                                : 'border-hairline bg-paper'
                                        }`}
                                    >
                                        <div className="flex items-start gap-3">
                                            <input
                                                type="radio"
                                                className="mt-1 size-4 accent-[var(--clinical)]"
                                                name="blood-reading"
                                                checked={bloodOption === 'thyrocare'}
                                                onChange={() => setBloodOption('thyrocare')}
                                            />
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-[14px] font-semibold text-ink">
                                                    Book Thyrocare home collection
                                                </span>
                                                <span className="mt-1 block text-[12.5px] text-ink-2">
                                                    <span className="lab">74+</span> biomarkers ·{' '}
                                                    <span className="lab line-through">
                                                        {formatInr(PLAN_THYROCARE_LIST_PRICE_INR)}
                                                    </span>{' '}
                                                    <span className="lab font-semibold text-clinical">Included</span>
                                                </span>
                                            </span>
                                        </div>
                                        {bloodOption === 'thyrocare' ? (
                                            <div className="mt-3 border-t border-clinical/15 pt-3">
                                                <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink">
                                                    <CalendarDays className="size-3.5" />
                                                    Choose a preferred window
                                                </p>
                                                <div className="mt-2 grid grid-cols-2 gap-2">
                                                    {(['7–9 AM', '9–11 AM'] as const).map((w) => (
                                                        <button
                                                            key={w}
                                                            type="button"
                                                            aria-pressed={collectionWindow === w}
                                                            onClick={() => setCollectionWindow(w)}
                                                            className={
                                                                collectionWindow === w
                                                                    ? 'h-auto rounded-lg px-2 py-2 text-[11.5px] bg-clinical text-clinical-foreground hover:bg-clinical'
                                                                    : 'h-auto rounded-lg border border-input px-2 py-2 text-[11.5px] bg-paper text-ink-2'
                                                            }
                                                        >
                                                            {w}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        ) : null}
                                    </label>

                                    <label
                                        className={`block cursor-pointer rounded-xl border p-3.5 ${
                                            bloodOption === 'upload'
                                                ? 'border-clinical bg-clinical/6'
                                                : 'border-hairline bg-paper'
                                        }`}
                                    >
                                        <div className="flex items-start gap-3">
                                            <input
                                                type="radio"
                                                className="mt-1 size-4 accent-[var(--clinical)]"
                                                name="blood-reading"
                                                checked={bloodOption === 'upload'}
                                                onChange={() => setBloodOption('upload')}
                                            />
                                            <span className="min-w-0 flex-1">
                                                <span className="flex items-baseline justify-between gap-3 text-[14px] font-semibold text-ink">
                                                    Upload a recent report{' '}
                                                    <span className="lab text-clinical">Included</span>
                                                </span>
                                                <span className="mt-1 block text-[12.5px] text-ink-2">
                                                    Under 60 days old · auto-checked for required markers
                                                </span>
                                            </span>
                                        </div>
                                    </label>
                                </div>
                            </fieldset>

                            <NoGuessworkStrip />

                            <div className="mt-5 flex items-end justify-between gap-3 border-t border-hairline pt-5">
                                <span className="text-[13px] text-ink-2">Total today</span>
                                <span className="lab text-[25px] leading-none text-clinical">
                                    {formatInr(totalAmount)}
                                </span>
                            </div>

                            <PlanCheckoutButton
                                bloodOption={bloodOption}
                                collectionWindow={collectionWindow}
                                userName={user?.name || ''}
                                phoneNumber={user?.phoneNumber || ''}
                                isLoggedIn={!!user}
                                onNeedLogin={needLogin}
                                className={kitCtaClass}
                            >
                                Get my package <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                            </PlanCheckoutButton>

                            <div className="mt-3 flex justify-center">
                                <ReviewsPill />
                            </div>
                            <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                                Payment reserves your package. Dispatch is 5–7 working days after doctor sign-off.
                            </p>
                        </div>
                    </div>
                </section>

                <aside aria-label="Offer details" className="mx-auto max-w-[1120px] px-6 py-4">
                    <ul className="grid gap-2 rounded-2xl bg-cream px-5 py-4 text-[13px] text-ink-2 sm:grid-cols-3 sm:gap-5 sm:text-center">
                        <li>
                            <strong className="text-ink">7 days</strong> before this personalized report expires
                        </li>
                        <li>
                            Thyrocare home-collection availability is <strong className="text-ink">limited each week</strong>
                        </li>
                        <li>
                            <strong className="lab text-ink">{formatInr(PLAN_PACKAGE_PRICE_INR)}</strong> introductory
                            package price · regular{' '}
                            <span className="lab line-through">{formatInr(PLAN_PACKAGE_LIST_PRICE_INR)}</span>
                        </li>
                    </ul>
                </aside>

                {/* Founder */}
                <section id="founder" className="mx-auto max-w-[1120px] scroll-mt-[calc(var(--dev-banner-h)_+_132px)] px-6 py-10 sm:py-14">
                    <div className="grid items-center gap-6 md:grid-cols-2 md:gap-12">
                        <div className="group relative overflow-hidden rounded-2xl border border-hairline bg-cream">
                            <img
                                src={PLAN_ASSETS.boxLifestyle}
                                alt="Uveraa kit box with a personalized daily sachet on linen"
                                loading="lazy"
                                className="aspect-[4/3] w-full object-cover"
                            />
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                                <span className="flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_12px_36px_-16px_rgba(25,21,16,0.8)]">
                                    <Play className="size-6" />
                                </span>
                            </span>
                        </div>
                        <div>
                            <p className="eyebrow">Why Uveraa</p>
                            <h2 className="mt-2 text-[26px] sm:text-[34px]">A message from our founder</h2>
                            <ul className="mt-5 space-y-3">
                                {FOUNDER_POINTS.map((p) => (
                                    <li key={p} className="flex items-start gap-2.5 text-[15px] leading-relaxed text-ink-2">
                                        <Check className="mt-1 size-4 shrink-0 text-clinical" />
                                        {p}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                </section>

                {/* Team */}
                <section id="team" className="scroll-mt-[calc(var(--dev-banner-h)_+_132px)] bg-cream/70 py-10 sm:py-14">
                    <div className="mx-auto max-w-[1120px] px-6">
                        <div className="max-w-2xl">
                            <p className="eyebrow">Who signs off</p>
                            <h2 className="mt-2 text-[26px] sm:text-[34px]">
                                A real clinical team reviews every package
                            </h2>
                            <p className="mt-3 text-[14.5px] leading-relaxed text-ink-2">
                                Nothing is dispatched on an algorithm alone.
                            </p>
                        </div>
                        <ul className="-mx-6 mt-6 flex snap-x snap-mandatory gap-3 overflow-x-auto px-6 pb-2 [scrollbar-width:none] sm:mx-0 sm:gap-4 sm:px-0 sm:overflow-visible sm:grid sm:grid-cols-3">
                            {TEAM.map((m) => (
                                <li
                                    key={m.name}
                                    className="surface w-[82%] shrink-0 snap-start overflow-hidden bg-paper transition-transform duration-200 hover:-translate-y-0.5 sm:w-auto"
                                >
                                    <img
                                        src={m.img}
                                        alt={m.alt}
                                        loading="lazy"
                                        width={640}
                                        height={640}
                                        className="h-[170px] w-full object-cover object-top sm:h-[190px]"
                                    />
                                    <div className="flex flex-col gap-1 p-4">
                                        <h3 className="text-[18px]">{m.name}</h3>
                                        <p className="text-[13px] text-clinical">{m.role}</p>
                                        <p className="lab text-[12px] text-muted-foreground">{m.creds}</p>
                                        <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">{m.blurb}</p>
                                    </div>
                                </li>
                            ))}
                        </ul>
                        <ul className="mt-4 grid gap-2 sm:mt-5 sm:grid-cols-2 sm:gap-3">
                            {TEAM_GUARANTEES.map((g, i) => {
                                const Icon = [ClipboardCheck, FlaskConical, ShieldCheck, Lock][i]!;
                                return (
                                    <li
                                        key={g}
                                        className="surface flex items-start gap-2.5 bg-paper px-4 py-3 transition-transform duration-200 hover:-translate-y-0.5"
                                    >
                                        <Icon className="mt-0.5 size-4 shrink-0 text-clinical" strokeWidth={1.5} />
                                        <span className="text-[13.5px] leading-relaxed text-ink-2">{g}</span>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                </section>

                {/* Compare */}
                <section id="why" className="mx-auto max-w-[1120px] scroll-mt-[calc(var(--dev-banner-h)_+_132px)] px-6 py-10 sm:py-14">
                    <h2 className="text-[26px] sm:text-[34px]">The old way vs the Uveraa way</h2>
                    <div className="surface mt-5 overflow-hidden">
                        <div className="grid grid-cols-2 border-b border-hairline">
                            <p className="px-4 py-3 text-[12.5px] text-muted-foreground sm:px-6">The old way</p>
                            <p className="bg-clinical/8 px-4 py-3 text-[12.5px] font-medium text-clinical sm:px-6">
                                The Uveraa way
                            </p>
                        </div>
                        <ul>
                            {COMPARE_ROWS.map(([oldWay, newWay], i) => (
                                <li
                                    key={oldWay}
                                    className={`grid grid-cols-2 border-b border-hairline last:border-b-0 ${
                                        i % 2 === 1 ? 'bg-cream/60' : ''
                                    }`}
                                >
                                    <span className="px-4 py-3.5 text-[14px] leading-snug text-ink-2 sm:px-6 sm:text-[15px]">
                                        {oldWay}
                                    </span>
                                    <span className="bg-clinical/8 px-4 py-3.5 text-[14px] font-medium leading-snug text-ink sm:px-6 sm:text-[15px]">
                                        {newWay.replace('{name}', firstName)}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>

                {/* Reviews */}
                <section id="reviews" className="scroll-mt-[calc(var(--dev-banner-h)_+_132px)] bg-cream/70 py-10 sm:py-14">
                    <div className="mx-auto max-w-[1120px] px-6">
                        <div className="flex flex-wrap items-end justify-between gap-3">
                            <div className="min-w-0">
                                <p className="eyebrow">What people say</p>
                                <h2 className="mt-2 text-[26px] sm:text-[34px]">Verified customer reviews</h2>
                            </div>
                            <div className="flex items-center gap-2">
                                <Stars />
                                <span className="lab text-[15px] text-ink">4.8</span>
                                <span className="text-[13px] text-muted-foreground">· 312 reviews</span>
                            </div>
                        </div>
                        <ul className="-mx-6 mt-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-6 pb-2 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-2 md:gap-4 md:overflow-visible md:px-0">
                            {REVIEWS.map((r) => (
                                <li
                                    key={r.name}
                                    className="surface flex h-auto w-[82%] shrink-0 snap-start flex-col gap-3 bg-paper p-4 transition-transform duration-200 hover:-translate-y-0.5 sm:p-5 md:w-auto"
                                >
                                    <div className="flex items-center gap-3">
                                        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-clinical/10 text-[13px] font-semibold text-clinical">
                                            {r.initials}
                                        </span>
                                        <div className="min-w-0">
                                            <p className="truncate text-[14.5px] font-medium text-ink">{r.name}</p>
                                            <p className="text-[12px] text-muted-foreground">
                                                {r.place} · {r.tenure}
                                            </p>
                                        </div>
                                        <BadgeCheck
                                            className="ml-auto size-4 shrink-0 text-clinical"
                                            strokeWidth={1.5}
                                            aria-label="Verified customer"
                                        />
                                    </div>
                                    <Stars filled={r.stars} />
                                    <p className="text-[14px] leading-relaxed text-ink-2">“{r.quote}”</p>
                                    <p className="lab mt-auto rounded-lg bg-cream px-3 py-2 text-[12px] text-clinical">
                                        {r.marker}
                                    </p>
                                </li>
                            ))}
                        </ul>
                        <p className="mt-1 text-[12px] text-muted-foreground md:hidden">Swipe for more reviews</p>
                    </div>
                </section>

                {/* FAQ */}
                <section id="faq" className="mx-auto max-w-3xl scroll-mt-[calc(var(--dev-banner-h)_+_132px)] px-6 py-10 sm:py-14">
                    <div>
                        <p className="eyebrow">Questions</p>
                        <h2 className="mt-2 text-[26px] sm:text-[34px]">Before you decide</h2>
                    </div>
                    <div className="mt-6 w-full">
                        {FAQS.map((item, i) => {
                            const open = openFaq === i;
                            return (
                                <div key={item.q} className="border-b border-hairline">
                                    <h3 className="flex">
                                        <button
                                            type="button"
                                            aria-expanded={open}
                                            onClick={() => setOpenFaq(open ? null : i)}
                                            className="flex flex-1 items-center justify-between py-4 cursor-pointer text-left text-[16px] font-medium text-ink"
                                        >
                                            {item.q}
                                            <ChevronDown
                                                className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
                                                    open ? 'rotate-180' : ''
                                                }`}
                                            />
                                        </button>
                                    </h3>
                                    {open ? (
                                        <div className="pb-4 text-[14px] leading-relaxed text-ink-2">{item.a}</div>
                                    ) : null}
                                </div>
                            );
                        })}
                    </div>
                    <div className="mt-8 flex gap-3 rounded-2xl bg-cream-2 p-5 text-[13px] leading-relaxed text-ink-2">
                        <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
                        <p>
                            This report is generated from your questionnaire responses only. It is not a diagnosis, not
                            a confirmed blood result, and not a treatment recommendation. Do not start supplementation
                            based on this report alone. Not intended to diagnose, treat, cure, or prevent any disease.
                        </p>
                    </div>
                </section>

                {/* CTA */}
                <section id="cta" className="mx-auto max-w-[1120px] px-6 pb-14 sm:pb-20">
                    <div className="group relative overflow-hidden rounded-3xl border border-hairline bg-ink">
                        <img
                            src={PLAN_ASSETS.morning}
                            alt="Morning light on a kitchen counter with a glass of water"
                            loading="lazy"
                            className="absolute inset-0 size-full object-cover opacity-45 transition-transform duration-[1200ms] ease-out group-hover:scale-105"
                        />
                        <div
                            className="absolute inset-0 bg-gradient-to-t from-ink via-ink/80 to-ink/35"
                            aria-hidden="true"
                        />
                        <div className="relative px-6 py-12 text-center sm:px-10 sm:py-16">
                            <h2 className="mx-auto max-w-2xl text-[30px] leading-tight text-cream sm:text-[42px]">
                                Ready to stop guessing, {firstName}?
                            </h2>
                            <p className="mx-auto mt-3 max-w-md text-[14.5px] leading-relaxed text-cream/80">
                                One sachet a day, set by your markers and signed off by a doctor.
                            </p>
                            <div className="mt-7 flex flex-col items-center gap-3">
                                <PlanCheckoutButton
                                    bloodOption={bloodOption}
                                    collectionWindow={collectionWindow}
                                    userName={user?.name || ''}
                                    phoneNumber={user?.phoneNumber || ''}
                                    isLoggedIn={!!user}
                                    onNeedLogin={needLogin}
                                    className="inline-flex items-center justify-center gap-2 h-auto rounded-full bg-primary px-7 py-4 text-[16px] font-medium text-primary-foreground shadow transition-transform hover:-translate-y-0.5 hover:bg-primary-hover active:translate-y-0 tap disabled:opacity-50"
                                >
                                    Get my package
                                    <ArrowRight className="size-4" />
                                </PlanCheckoutButton>
                                <ReviewsPill dark />
                                <p className="text-[13px] text-cream/70">Total today · {formatInr(totalAmount)}</p>
                                <p className="text-[12.5px] text-cream/60">
                                    Refunded if a doctor says you don&apos;t need supplementation
                                </p>
                            </div>
                        </div>
                    </div>
                </section>
            </main>

            <footer className="border-t border-hairline bg-cream-2/50">
                <div className="mx-auto grid max-w-[1120px] gap-8 px-6 py-10 sm:grid-cols-4">
                    <div>
                        <p className="text-[20px] font-medium lowercase tracking-[-0.03em] text-ink">uveraa</p>
                        <p className="mt-2 text-[13px] text-ink-2">Your Body. Your Truth.</p>
                    </div>
                    <div>
                        <p className="text-[13px] font-semibold text-ink">Company</p>
                        <ul className="mt-2 space-y-1.5 text-[13px] text-ink-2">
                            <li>
                                <a href="#founder" className="hover:text-ink">
                                    Why Uveraa
                                </a>
                            </li>
                            <li>
                                <a href="#how" className="hover:text-ink">
                                    How it works
                                </a>
                            </li>
                            <li>
                                <a href="/" className="hover:text-ink">
                                    Contact
                                </a>
                            </li>
                        </ul>
                    </div>
                    <div>
                        <p className="text-[13px] font-semibold text-ink">Your package</p>
                        <ul className="mt-2 space-y-1.5 text-[13px] text-ink-2">
                            <li>
                                <a href="#report" className="hover:text-ink">
                                    Your report
                                </a>
                            </li>
                            <li>
                                <a href="#kit" className="hover:text-ink">
                                    Your 30-day kit
                                </a>
                            </li>
                            <li>
                                <a href="#faq" className="hover:text-ink">
                                    FAQ
                                </a>
                            </li>
                        </ul>
                    </div>
                    <div>
                        <p className="text-[13px] font-semibold text-ink">Legal</p>
                        <ul className="mt-2 space-y-1.5 text-[13px] text-ink-2">
                            <li>
                                <a href="/privacy" className="hover:text-ink">
                                    Privacy
                                </a>
                            </li>
                            <li>
                                <a href="/terms" className="hover:text-ink">
                                    Terms
                                </a>
                            </li>
                            <li>
                                <a href="/refund" className="hover:text-ink">
                                    Refund policy
                                </a>
                            </li>
                        </ul>
                    </div>
                </div>
                <p className="mx-auto max-w-[1120px] px-6 pb-8 text-[12px] text-muted-foreground">
                    Not intended to diagnose, treat, cure or prevent any disease. Blood work fulfilled via Thyrocare.
                </p>
            </footer>

            <LoginModal
                isOpen={loginOpen}
                onClose={() => setLoginOpen(false)}
                redirectPath="/plan"
            />

            {/* Soft nudge if somehow landed without session after auth settles */}
            {!authLoading && !user ? (
                <div className="fixed bottom-4 inset-x-0 z-40 flex justify-center px-4 pointer-events-none">
                    <button
                        type="button"
                        onClick={() => {
                            setLoginOpen(true);
                        }}
                        className="pointer-events-auto rounded-full border border-hairline bg-paper px-4 py-2 text-[13px] text-ink shadow-sm"
                    >
                        Log in to unlock your package
                    </button>
                </div>
            ) : null}
        </div>
    );
}

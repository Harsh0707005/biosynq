'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    ArrowRight,
    BadgeCheck,
    CalendarCheck,
    CalendarDays,
    ChartLine,
    Check,
    ChevronDown,
    ClipboardCheck,
    Droplet,
    Facebook,
    Fish,
    FlaskConical,
    Globe,
    Info,
    Instagram,
    Leaf,
    Lock,
    LockKeyhole,
    Microscope,
    Moon,
    PackageCheck,
    Play,
    ShieldCheck,
    X,
    Sparkles,
    Star,
    Stethoscope,
    Sun,
    Zap,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { SOCIAL_LINKS } from '@/lib/social';
import LoginModal from '@/components/LoginModal';
import {
    PLAN_BLOOD_PRICE_INR,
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
import { PLAN_THANK_YOU_PATH } from '@/lib/quiz/quizParts';
import UveraaLogo from '@/components/UveraaLogo';
import {
    COMPARE_ROWS,
    REPORT_TOOLTIPS,
    REPORT_USPS,
    FAQS,
    FOUNDER_POINTS,
    GALLERY,
    HOW_VIDEO,
    INCLUDED,
    NEXT_STEPS,
    PACKAGE_DETAILS,
    PLAN_ASSETS,
    PROBABLE_SUPPLEMENTS,
    REVIEWS,
    TEAM,
    TEAM_GUARANTEES,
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

/** The explainer film plays at double speed; 22 seconds of it is slow to sit through. */
const HOW_VIDEO_SPEED = 2;

/**
 * The small orange "i" beside a number, and the note it opens.
 *
 * It pulses because people were walking past these numbers without ever learning what they
 * meant. Click rather than hover: on a phone there is no hover, and this is the only way in.
 */
function InfoNote({ label, children }: { label: string; children: React.ReactNode }) {
    const [open, setOpen] = useState(false);

    return (
        <span className="relative inline-flex">
            <button
                type="button"
                aria-label={label}
                aria-expanded={open}
                onClick={() => setOpen((v) => !v)}
                className="plan-info-pulse inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary/10 text-primary transition-all hover:scale-110 hover:bg-primary/15 hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
                <Info className="size-4" aria-hidden="true" />
            </button>
            {open ? (
                <>
                    {/* On a phone these notes ran off the edge of the screen when the button sat
                        near it, so below sm the note is a sheet pinned to the bottom instead. */}
                    <span
                        aria-hidden="true"
                        onClick={() => setOpen(false)}
                        className="fixed inset-0 z-40 bg-ink/20 sm:hidden"
                    />
                    <span
                        role="note"
                        className="fixed inset-x-4 bottom-4 z-50 block rounded-xl border border-hairline bg-paper p-4 text-left text-[13.5px] font-normal leading-relaxed text-ink-2 shadow-lg sm:absolute sm:inset-x-auto sm:bottom-full sm:left-0 sm:z-30 sm:mb-2 sm:w-[240px] sm:p-3 sm:text-[13px]"
                    >
                        {children}
                    </span>
                </>
            ) : null}
        </span>
    );
}

/**
 * A quiet way into the founder's film, parked out of the way of the page. It can be dismissed,
 * because a floating button that cannot be closed is just in the way.
 */
function FounderVideoButton() {
    const [dismissed, setDismissed] = useState(false);
    const [open, setOpen] = useState(false);

    if (dismissed) return null;

    return (
        <>
            <div className="fixed bottom-32 left-4 z-50 md:bottom-6">
                <div className="relative">
                    <button
                        type="button"
                        onClick={() => setOpen(true)}
                        aria-label="Play founder video"
                        className="flex size-14 items-center justify-center rounded-full border border-hairline bg-paper shadow-[0_10px_30px_-18px_rgba(25,21,16,0.7)] transition-transform hover:scale-105 tap"
                    >
                        <Play className="size-5 text-primary" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        onClick={() => setDismissed(true)}
                        aria-label="Dismiss founder video"
                        className="absolute -right-1 -top-1 grid size-6 place-items-center rounded-full border border-hairline bg-paper text-muted-foreground"
                    >
                        <X className="size-3" aria-hidden="true" />
                    </button>
                </div>
            </div>

            {open ? (
                <div
                    className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/60 p-4"
                    role="dialog"
                    aria-modal="true"
                    aria-label="A word from our founder"
                    onClick={() => setOpen(false)}
                >
                    <div
                        className="w-full max-w-lg rounded-2xl border border-hairline bg-paper p-4"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between gap-3">
                            <h2 className="text-[20px]">A word from our founder</h2>
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                aria-label="Close"
                                className="grid size-8 place-items-center rounded-full border border-hairline text-ink-2"
                            >
                                <X className="size-4" />
                            </button>
                        </div>
                        {/* Speech, but the founder is on screen saying it; no transcript track exists. */}
                        <video
                            className="mt-3 w-full rounded-xl"
                            src={PLAN_ASSETS.founderVideo}
                            poster={PLAN_ASSETS.founderPoster}
                            controls
                            autoPlay
                            playsInline
                        />
                    </div>
                </div>
            ) : null}
        </>
    );
}

/** Icons for the probable supplements, in the order planContent lists them. */
const SUPPLEMENT_ICONS = [Sun, Moon, Fish, Zap, Leaf, Droplet] as const;

/** Icons for the post-purchase timeline, in the order planContent lists the steps. */
const NEXT_STEP_ICONS = [CalendarCheck, PackageCheck, ChartLine, FlaskConical] as const;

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
    const router = useRouter();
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
    const [galleryIdx, setGalleryIdx] = useState(0);
    const [openFaq, setOpenFaq] = useState<number | null>(null);
    const [loginOpen, setLoginOpen] = useState(false);
    const [showAllSignals, setShowAllSignals] = useState(false);
    const [methodOpen, setMethodOpen] = useState(false);
    const [promoInput, setPromoInput] = useState('');
    const [promoOpen, setPromoOpen] = useState(false);
    const [promoBusy, setPromoBusy] = useState(false);
    const [promoError, setPromoError] = useState<string | null>(null);
    const [promo, setPromo] = useState<{
        code: string;
        discountAmount: number;
        finalAmount: number;
    } | null>(null);
    /** The film ships in two crops; the poster has to follow whichever one is playing. */
    const [wideViewport, setWideViewport] = useState(false);
    const howVideoRef = useRef<HTMLVideoElement | null>(null);

    const firstName = apiFirstName || firstNameFrom(user?.name);
    const { totalAmount } = useMemo(
        () => resolvePlanCheckoutAmount(bloodOption),
        [bloodOption],
    );

    // Someone who has already paid has no business on a page whose only button is Buy Now:
    // one did exactly that and started a second ₹2,999 checkout. Their next step is the
    // blood-work page.
    useEffect(() => {
        if (authLoading || !user) return;
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch('/api/plan/blood-step');
                if (!res.ok) return;
                const step = await res.json();
                if (!cancelled && step?.paid) router.replace(PLAN_THANK_YOU_PATH);
            } catch {
                // A failed check leaves the page as it is; the server still refuses a second order.
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [user, authLoading, router]);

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

    useEffect(() => {
        const mq = window.matchMedia('(min-width: 768px)');
        const sync = () => setWideViewport(mq.matches);
        sync();
        mq.addEventListener('change', sync);
        return () => mq.removeEventListener('change', sync);
    }, []);

    // The explainer runs 22 seconds at its own pace, which reads as slow on the page.
    useEffect(() => {
        const video = howVideoRef.current;
        if (!video) return;
        const setRate = () => {
            video.playbackRate = HOW_VIDEO_SPEED;
        };
        setRate();
        // Switching sources at a breakpoint resets the rate, so reapply it on load.
        video.addEventListener('loadedmetadata', setRate);
        return () => video.removeEventListener('loadedmetadata', setRate);
    }, [wideViewport]);

    const applyPromo = async () => {
        const code = promoInput.trim();
        if (!code) {
            setPromoError('Enter a promo code first.');
            return;
        }
        setPromoBusy(true);
        setPromoError(null);
        try {
            const res = await fetch('/api/plan/checkout/promo', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ promoCode: code, bloodOption }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.ok) {
                setPromo(null);
                setPromoError(data?.error || 'That promo code could not be applied.');
                return;
            }
            setPromo({
                code: data.code,
                discountAmount: data.discountAmount,
                finalAmount: data.finalAmount,
            });
            setPromoInput(data.code);
        } catch {
            setPromoError('That promo code could not be applied.');
        } finally {
            setPromoBusy(false);
        }
    };

    // The discount is a share of a total that changes with the blood-work choice, so a code
    // checked against the old total is re-checked rather than silently carried over.
    useEffect(() => {
        if (!promo) return;
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch('/api/plan/checkout/promo', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ promoCode: promo.code, bloodOption }),
                });
                const data = await res.json().catch(() => ({}));
                if (cancelled) return;
                if (!res.ok || !data?.ok) {
                    setPromo(null);
                    setPromoError(data?.error || 'That promo code could not be applied.');
                    return;
                }
                setPromo({ code: data.code, discountAmount: data.discountAmount, finalAmount: data.finalAmount });
            } catch {
                // Leave the applied code alone on a network blip; checkout re-checks it anyway.
            }
        })();
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [bloodOption]);

    const payableAmount = promo ? promo.finalAmount : totalAmount;

    /**
     * On a phone the real Buy Now sits a long way down the page, so a copy of it rides the bottom
     * edge until one of the real ones scrolls into view, then steps aside so two buttons are never
     * on screen at once. The margin makes it step aside as the real block reaches the bar, not once
     * it has already been covered by it.
     */
    const [buyBlockInView, setBuyBlockInView] = useState(false);
    useEffect(() => {
        const blocks = Array.from(document.querySelectorAll('[data-buy-block]'));
        if (blocks.length === 0 || typeof IntersectionObserver === 'undefined') return;
        const inView = new Set<Element>();
        const observer = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (entry.isIntersecting) inView.add(entry.target);
                    else inView.delete(entry.target);
                }
                setBuyBlockInView(inView.size > 0);
            },
            { rootMargin: '0px 0px -104px 0px' },
        );
        blocks.forEach((b) => observer.observe(b));
        return () => observer.disconnect();
    }, []);

    const scrollToKit = () => {
        // Land on the button they came to press, not the top of the section above it.
        const target = document.getElementById('buy-now') ?? document.getElementById('kit');
        target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
            <div aria-hidden="true" className="fixed inset-x-0 top-[var(--chrome-top-h)] z-[60] h-[3px] origin-left bg-primary" />

            <header className="fixed inset-x-0 top-[calc(var(--chrome-top-h)_+_3px)] z-50 border-b border-transparent bg-paper/90 backdrop-blur-sm transition-colors duration-300">
                <nav aria-label="Primary" className="mx-auto flex max-w-[1120px] items-center gap-4 px-6 py-3">
                    <a href="#report" className="flex items-center gap-2 tap">
                        <UveraaLogo size={26} />
                    </a>
                    <p className="mx-auto hidden text-[13px] text-muted-foreground md:block">
                        Your supplement package + kit
                    </p>
                    <button
                        type="button"
                        onClick={scrollToKit}
                        className="ml-auto hidden items-center gap-1.5 rounded-full bg-ink px-4 py-2.5 text-[13.5px] font-medium text-cream transition-colors hover:bg-ink-2 md:ml-0 md:inline-flex tap"
                    >
                        Get my package
                        <ArrowRight className="size-3.5" />
                    </button>
                </nav>
            </header>

            <main className="pb-32 pt-[75px]">
                {/* Report hero */}
                <section id="report" className="mx-auto max-w-[1120px] scroll-mt-[calc(var(--chrome-top-h)_+_132px)] px-6 pb-10 pt-6 sm:pb-14 sm:pt-12">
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

                    <div className="mt-8 grid gap-6 lg:grid-cols-[300px_1fr] lg:items-center lg:gap-10">
                        <div className="surface overflow-hidden">
                            <div className="flex justify-center p-5">
                            {reportState === 'ready' ? (
                                <div className="flex flex-col items-center">
                                    <ScoreRing score={report.overallScore} />
                                    <p className="sr-only">
                                        Provisional body score {report.overallScore} out of 100. {report.label}.
                                    </p>
                                    <p className="mt-4 flex items-center gap-1 text-[13px] text-muted-foreground">
                                        Provisional body score
                                        <InfoNote label={REPORT_TOOLTIPS.score.label}>
                                            <strong className="block text-ink">
                                                {REPORT_TOOLTIPS.score.title}
                                            </strong>
                                            <span className="mt-1 block">
                                                Your <strong className="text-ink">{report.overallScore}/100</strong>{' '}
                                                {REPORT_TOOLTIPS.score.body}
                                            </span>
                                        </InfoNote>
                                    </p>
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
                            <div
                                className="hero-signal-visual relative border-t border-hairline bg-cream px-5 py-4"
                                aria-label="Questionnaire signals become a blood-confirmed supplement package"
                            >
                                <div className="flex items-center justify-between gap-2 text-[11px] text-ink-2">
                                    <span className="flex items-center gap-1.5">
                                        <ClipboardCheck className="size-3.5 text-clinical" strokeWidth={1.5} />
                                        Your signals
                                    </span>
                                    <span aria-hidden="true" className="h-px flex-1 bg-hairline" />
                                    <span className="flex items-center gap-1.5">
                                        <Droplet className="size-3.5 text-clinical" strokeWidth={1.5} />
                                        Blood-confirmed
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div>
                            <ul className="flex flex-wrap gap-x-8 gap-y-4">
                                <li>
                                    <p className="lab text-[30px] leading-none text-ink">{reportState === 'ready' ? report.deficiencySignals : '—'}</p>
                                    <p className="mt-1.5 flex items-center gap-1 text-[13px] text-muted-foreground">
                                        Deficiency signals
                                        <InfoNote label={REPORT_TOOLTIPS.deficiencySignals.label}>
                                            {REPORT_TOOLTIPS.deficiencySignals.body}
                                        </InfoNote>
                                    </p>
                                </li>
                                <li>
                                    <p className="lab text-[30px] leading-none text-ink">{reportState === 'ready' ? report.highPriority : '—'}</p>
                                    <p className="mt-1.5 flex items-center gap-1 text-[13px] text-muted-foreground">
                                        High priority
                                        <InfoNote label={REPORT_TOOLTIPS.highPriority.label}>
                                            {REPORT_TOOLTIPS.highPriority.body}
                                        </InfoNote>
                                    </p>
                                </li>
                            </ul>

                            <div className="surface mt-5 p-5">
                                <div className="flex items-baseline justify-between gap-3">
                                    <h2 className="text-[19px]">How your domains read today</h2>
                                    {reportState === 'ready' ? (
                                        <button
                                            type="button"
                                            aria-expanded={showAllSignals}
                                            onClick={() => setShowAllSignals((v) => !v)}
                                            className="h-auto cursor-pointer p-0 text-[13px] font-medium text-primary underline-offset-4 hover:underline"
                                        >
                                            {showAllSignals ? 'Hide signals' : 'See all signals'}
                                        </button>
                                    ) : null}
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
                                                    {showAllSignals && reportState === 'ready' ? (
                                                        <span className="lab mr-1.5 text-ink">{d.score}/100</span>
                                                    ) : null}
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
                                {showAllSignals && reportState === 'ready' ? (
                                    <p className="mt-5 border-t border-hairline pt-4 text-[13px] leading-relaxed text-ink-2">
                                        All 6 questionnaire signals are reflected in the probable supplement list
                                        below. Blood work determines what is included and at what dose.
                                    </p>
                                ) : null}
                                <p className="mt-4 flex items-center gap-1.5 text-[12.5px] text-blood">
                                    <Droplet className="size-3.5" />
                                    Dosage stays locked until your blood work is read.
                                </p>
                            </div>
                        </div>
                    </div>

                    <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                        {REPORT_USPS.map((usp, i) => {
                            const Icon = [Microscope, LockKeyhole][i] ?? ShieldCheck;
                            return (
                                <li
                                    key={usp.title}
                                    className="flex items-start gap-2.5 rounded-xl border border-clinical/20 bg-clinical/6 px-4 py-3"
                                >
                                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-paper text-clinical">
                                        <Icon className="size-4" strokeWidth={1.6} />
                                    </span>
                                    <span>
                                        <strong className="block text-[13.5px] text-ink">{usp.title}</strong>
                                        <span className="mt-0.5 block text-[12.5px] leading-relaxed text-ink-2">
                                            {usp.body}
                                        </span>
                                    </span>
                                </li>
                            );
                        })}
                    </ul>

                    <div className="mt-7 rounded-2xl border border-hairline bg-paper p-5 sm:p-6">
                        <div className="flex flex-wrap items-end justify-between gap-2">
                            <div>
                                <p className="eyebrow">Your probable supplements</p>
                                <h2 className="mt-1 text-[22px] sm:text-[28px]">5–7 for your body</h2>
                            </div>
                            <button
                                type="button"
                                aria-expanded={methodOpen}
                                onClick={() => setMethodOpen((v) => !v)}
                                className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-left text-[12.5px] font-medium text-clinical underline decoration-dotted underline-offset-4 transition-colors hover:text-ink"
                            >
                                How we read your report
                                <Info className="size-3.5" strokeWidth={1.5} />
                            </button>
                        </div>
                        {methodOpen ? (
                            <p className="mt-3 rounded-xl bg-cream px-4 py-3 text-[12.5px] leading-relaxed text-ink-2">
                                Your answers are scored across six domains, and the lowest-scoring ones point to the
                                nutrients most likely to be short. That is a shortlist, not a prescription. Blood work
                                confirms which of these your body is actually low on, and a doctor sets every dose
                                before anything is filled.
                            </p>
                        ) : null}
                        <ul className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                            {PROBABLE_SUPPLEMENTS.map((s, i) => {
                                const Icon = SUPPLEMENT_ICONS[i] ?? Sparkles;
                                return (
                                    <li key={s.name} className="min-w-0 rounded-xl bg-cream p-3">
                                        <div className="flex items-center gap-2">
                                            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-paper text-clinical">
                                                <Icon className="size-3.5" strokeWidth={1.6} />
                                            </span>
                                            <h3 className="min-w-0 text-[14px] leading-tight">{s.name}</h3>
                                        </div>
                                        <p className="mt-2 text-[12px] leading-relaxed text-ink-2">{s.body}</p>
                                        <p className="mt-2 flex items-center gap-1 text-[10.5px] leading-tight text-blood">
                                            <Lock className="size-3" />
                                            Dosage locked until blood work
                                        </p>
                                    </li>
                                );
                            })}
                        </ul>
                        <p className="mt-4 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                            <Lock className="size-3.5" />
                            <span>
                                <strong className="text-ink">Private to you</strong> — used only to build your package.
                            </span>
                        </p>
                    </div>

                    <div className="mt-6">
                        <div className="flex flex-wrap items-center gap-3">
                            <button type="button" onClick={scrollToKit} className={ctaClass}>
                                Get my package
                                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                            </button>
                            <ReviewsPill />
                            <a
                                href="#team"
                                className="inline-flex min-h-11 items-center text-[13px] font-medium text-clinical underline decoration-dotted underline-offset-4 transition-colors hover:text-ink"
                            >
                                See clinical team
                            </a>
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
                <section id="how" className="mx-auto max-w-[1120px] scroll-mt-[calc(var(--chrome-top-h)_+_132px)] px-6 py-8 sm:py-12">
                    <h2 className="sr-only">How it works — five steps, no guesswork</h2>
                    <div className="overflow-hidden">
                        {/* Silent explainer film, so there is no speech to caption. */}
                        <video
                            ref={howVideoRef}
                            className="block aspect-[4/5] w-full md:aspect-video"
                            autoPlay
                            muted
                            loop
                            playsInline
                            controls
                            preload="auto"
                            poster={wideViewport ? HOW_VIDEO.desktopPoster : HOW_VIDEO.poster}
                            aria-label={HOW_VIDEO.label}
                        >
                            <source media="(min-width: 768px)" src={HOW_VIDEO.desktopWebm} type="video/webm" />
                            <source media="(min-width: 768px)" src={HOW_VIDEO.desktopMp4} type="video/mp4" />
                            <source src={HOW_VIDEO.mobileWebm} type="video/webm" />
                            <source src={HOW_VIDEO.mobileMp4} type="video/mp4" />
                        </video>
                    </div>
                    <p className="mt-2 text-[13px] leading-relaxed text-ink-2 md:mt-3 md:text-[14px]">
                        If a doctor decides you don&apos;t need supplementation yet, the package portion is refunded to
                        your original payment method within 7 working days.
                    </p>
                </section>

                {/* Demo */}
                <section id="demo" className="mx-auto max-w-[1120px] scroll-mt-[calc(var(--chrome-top-h)_+_132px)] px-6 pb-4">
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
                <section id="kit" className="mx-auto max-w-[1120px] scroll-mt-[calc(var(--chrome-top-h)_+_132px)] px-6 py-10 sm:py-14">
                    <div className="grid gap-8 lg:grid-cols-2 lg:items-start lg:gap-12">
                        <div>
                            <div className="flex items-start gap-3 sm:block">
                                <div className="relative h-[min(68svh,420px)] min-w-0 flex-1 overflow-hidden rounded-2xl border border-hairline bg-cream sm:aspect-[4/5] sm:h-auto">
                                    <img
                                        src={GALLERY[galleryIdx].src}
                                        alt={GALLERY[galleryIdx].alt}
                                        loading="lazy"
                                        className="h-full w-full object-contain"
                                    />
                                </div>
                                <ul
                                    className="flex w-[64px] shrink-0 flex-col gap-2 sm:mt-3 sm:grid sm:w-auto sm:grid-cols-4 sm:gap-3"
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
                        </div>

                        <div className="surface p-6 lg:sticky lg:top-[calc(var(--chrome-top-h)_+_132px)]">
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
                            <div className="mt-4 flex flex-wrap gap-2">
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[12.5px] font-medium text-primary-hover">
                                    <Sparkles className="size-3" />
                                    1 pouch, not 6 bottles
                                </span>
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-clinical/10 px-3 py-1 text-[12.5px] font-medium text-clinical">
                                    <Stethoscope className="size-3" />
                                    Doctor-signed
                                </span>
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-cream px-3 py-1 text-[12.5px] font-medium text-ink-2">
                                    <CalendarDays className="size-3" />
                                    Refined monthly
                                </span>
                            </div>
                            <h4 className="mt-6 text-[15px]">What&apos;s included</h4>
                            <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
                                {INCLUDED.map((item) => (
                                    <li
                                        key={item}
                                        className="inline-flex min-w-0 items-start gap-1.5 text-[12.5px] leading-snug text-ink"
                                    >
                                        <Check className="mt-0.5 size-3.5 shrink-0 text-clinical" />
                                        {item}
                                    </li>
                                ))}
                            </ul>

                            <fieldset className="mt-6 border-t border-hairline pt-5">
                                <legend className="text-[18px] font-semibold text-ink">
                                    Choose how we read your body
                                </legend>
                                <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
                                    Select your blood-work option. It is required to personalize your doses.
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
                                                <span className="block text-[14px] font-semibold leading-snug text-ink">
                                                    Supplement Package + Blood Work
                                                </span>
                                                <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                                                    <img
                                                        src={PLAN_ASSETS.thyrocareLogo}
                                                        alt="Thyrocare"
                                                        className="h-5 w-auto max-w-[94px] object-contain"
                                                    />
                                                    <strong className="text-[11.5px] text-ink">NABL Certified</strong>
                                                    <span className="text-[11.5px] text-ink-2">
                                                        Home collection · <span className="lab">74+</span> biomarkers
                                                    </span>
                                                </span>
                                                <span className="mt-2 grid grid-cols-2 gap-2 text-[11.5px] leading-snug text-ink-2">
                                                    <span>
                                                        Package{' '}
                                                        <span className="lab line-through">
                                                            {formatInr(PLAN_PACKAGE_LIST_PRICE_INR)}
                                                        </span>{' '}
                                                        <strong className="lab text-clinical">
                                                            {formatInr(PLAN_PACKAGE_PRICE_INR)}
                                                        </strong>
                                                    </span>
                                                    <span>
                                                        Blood work{' '}
                                                        <span className="lab line-through">
                                                            {formatInr(PLAN_THYROCARE_LIST_PRICE_INR)}
                                                        </span>{' '}
                                                        <strong className="lab text-clinical">
                                                            {formatInr(PLAN_BLOOD_PRICE_INR)}
                                                        </strong>
                                                    </span>
                                                </span>
                                                <span className="mt-2 flex items-baseline justify-between gap-3 border-t border-clinical/15 pt-2 text-[12px] font-medium text-ink">
                                                    Total today{' '}
                                                    <strong className="lab text-[16px] text-clinical">
                                                        {formatInr(PLAN_PACKAGE_PRICE_INR + PLAN_BLOOD_PRICE_INR)}
                                                    </strong>
                                                </span>
                                            </span>
                                        </div>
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
                                                <span className="block text-[14px] font-semibold leading-snug text-ink">
                                                    Supplement Package + Existing Blood Work Upload
                                                </span>
                                                <span className="mt-2 flex items-baseline justify-between gap-3 text-[11.5px] text-ink-2">
                                                    <span>
                                                        Package{' '}
                                                        <span className="lab line-through">
                                                            {formatInr(PLAN_PACKAGE_LIST_PRICE_INR)}
                                                        </span>{' '}
                                                        <strong className="lab text-clinical">
                                                            {formatInr(PLAN_PACKAGE_PRICE_INR)}
                                                        </strong>
                                                    </span>
                                                    <strong className="text-clinical">Upload free</strong>
                                                </span>
                                                <span className="mt-2 block text-[11.5px] leading-snug text-ink-2">
                                                    Report under <span className="lab">60</span> days old · checked for
                                                    required markers
                                                </span>
                                                <span className="mt-2 flex items-baseline justify-between gap-3 border-t border-clinical/15 pt-2 text-[12px] font-medium text-ink">
                                                    Total today{' '}
                                                    <strong className="lab text-[16px] text-clinical">
                                                        {formatInr(PLAN_PACKAGE_PRICE_INR)}
                                                    </strong>
                                                </span>
                                            </span>
                                        </div>
                                    </label>
                                </div>
                            </fieldset>

                            <div className="mt-4 rounded-xl border border-clinical/20 bg-clinical/6 p-4">
                                <div className="flex items-start gap-2.5">
                                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-paper text-clinical">
                                        <LockKeyhole className="size-4" strokeWidth={1.6} />
                                    </span>
                                    <div>
                                        <h4 className="text-[14px]">
                                            Your blood work &amp; health data are encrypted and private
                                        </h4>
                                        <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">
                                            Used only to build and refine your package. Read by your doctor and clinical
                                            team —{' '}
                                            <strong className="text-ink">
                                                never sold, never shared, never used for ads.
                                            </strong>
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* Promo code — sits with the total, where the arithmetic is visible. */}
                            <div className="mt-4 border-t border-hairline pt-4">
                                {promo ? (
                                    <div className="flex items-center justify-between gap-3">
                                        <span className="inline-flex items-center gap-1.5 rounded-full bg-clinical/10 px-3 py-1 text-[12.5px] font-medium text-clinical">
                                            <Check className="size-3" />
                                            {promo.code} applied
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setPromo(null);
                                                setPromoInput('');
                                                setPromoError(null);
                                            }}
                                            className="text-[12.5px] text-muted-foreground underline underline-offset-4"
                                        >
                                            Remove
                                        </button>
                                    </div>
                                ) : promoOpen ? (
                                    <div className="flex items-center gap-2">
                                        <input
                                            value={promoInput}
                                            onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    void applyPromo();
                                                }
                                            }}
                                            placeholder="Promo code"
                                            autoFocus
                                            className="min-w-0 flex-1 rounded-xl border border-hairline bg-paper px-3 py-2.5 text-[13.5px] uppercase tracking-[0.04em] text-ink outline-none focus:border-clinical"
                                        />
                                        <button
                                            type="button"
                                            onClick={applyPromo}
                                            disabled={promoBusy}
                                            className="shrink-0 rounded-xl bg-ink px-4 py-2.5 text-[13.5px] font-medium text-cream disabled:opacity-50"
                                        >
                                            {promoBusy ? 'Checking…' : 'Apply'}
                                        </button>
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => setPromoOpen(true)}
                                        className="text-[13px] font-medium text-primary-hover underline underline-offset-4"
                                    >
                                        Have a promo code?
                                    </button>
                                )}
                                {promoError && (
                                    <p className="mt-2 text-[12.5px] text-blood">{promoError}</p>
                                )}
                            </div>

                            <div data-buy-block>
                            <div className="mt-4 border-t border-hairline pt-4">
                                {promo && (
                                    <div className="mb-2 flex items-baseline justify-between gap-3 text-[13px]">
                                        <span className="text-ink-2">{promo.code}</span>
                                        <span className="lab text-clinical">
                                            −{formatInr(promo.discountAmount)}
                                        </span>
                                    </div>
                                )}
                                <div className="flex items-end justify-between gap-3">
                                    <span className="text-[13px] text-ink-2">Total today</span>
                                    <span className="flex items-baseline gap-2">
                                        {promo && (
                                            <span className="lab text-[15px] text-muted-foreground line-through">
                                                {formatInr(totalAmount)}
                                            </span>
                                        )}
                                        <span className="lab text-[25px] leading-none text-clinical">
                                            {formatInr(payableAmount)}
                                        </span>
                                    </span>
                                </div>
                            </div>

                            <div id="buy-now" className="scroll-mt-[calc(var(--chrome-top-h)_+_140px)]">
                                <PlanCheckoutButton
                                    bloodOption={bloodOption}
                                        promoCode={promo?.code ?? null}
                                    userName={user?.name || ''}
                                    phoneNumber={user?.phoneNumber || ''}
                                    isLoggedIn={!!user}
                                    onNeedLogin={needLogin}
                                    className={kitCtaClass}
                                >
                                    Buy Now <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                                </PlanCheckoutButton>
                            </div>
                            </div>

                            <div className="mt-3 flex justify-center">
                                <ReviewsPill />
                            </div>
                            <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                                Payment reserves your package. Dispatch is 5–7 working days after doctor sign-off.
                            </p>
                        </div>
                    </div>
                </section>

                {/* What's actually in the package */}
                <section id="package-details" className="bg-cream/70 py-10 sm:py-14">
                    <div className="mx-auto max-w-[1120px] px-6">
                        <div className="max-w-2xl">
                            <p className="eyebrow">Inside your kit</p>
                            <h2 className="mt-2 text-[26px] sm:text-[34px]">What&apos;s actually in your package</h2>
                            <p className="mt-3 text-[14.5px] text-ink-2">
                                No mystery box. Here&apos;s what {formatInr(PLAN_PACKAGE_PRICE_INR)} gets you.
                            </p>
                        </div>
                        <div className="mt-6 grid gap-3 md:grid-cols-3 md:gap-4">
                            {PACKAGE_DETAILS.map((card, i) => {
                                const Icon = [PackageCheck, FlaskConical, BadgeCheck][i] ?? PackageCheck;
                                return (
                                    <article
                                        key={card.title}
                                        className="surface h-full bg-paper p-5 transition-transform duration-200 hover:-translate-y-0.5"
                                    >
                                        <span className="grid size-10 place-items-center rounded-lg bg-clinical/10 text-clinical">
                                            <Icon className="size-5" strokeWidth={1.6} />
                                        </span>
                                        <h3 className="mt-4 text-[19px] leading-snug">{card.title}</h3>
                                        <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">{card.body}</p>
                                        {'note' in card && card.note ? (
                                            <p className="mt-3 border-t border-hairline pt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                                                {card.note}
                                            </p>
                                        ) : null}
                                    </article>
                                );
                            })}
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
                <section id="founder" className="mx-auto max-w-[1120px] scroll-mt-[calc(var(--chrome-top-h)_+_132px)] px-6 py-10 sm:py-14">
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

                {/* Compare */}
                <section id="why" className="mx-auto max-w-[1120px] scroll-mt-[calc(var(--chrome-top-h)_+_132px)] px-6 py-10 sm:py-14">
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

                {/* What happens next */}
                <section id="next" className="mx-auto max-w-[1120px] scroll-mt-[calc(var(--chrome-top-h)_+_96px)] px-6 py-10 sm:py-14">
                    <div className="max-w-2xl">
                        <p className="eyebrow">What next</p>
                        <h2 className="mt-2 text-[26px] sm:text-[34px]">What happens after you get your package</h2>
                    </div>
                    <ol className="next-timeline mt-7 grid gap-0 md:grid-cols-4">
                        {NEXT_STEPS.map((step, i) => {
                            const Icon = NEXT_STEP_ICONS[i] ?? PackageCheck;
                            return (
                                <li
                                    key={step.title}
                                    className="relative grid grid-cols-[44px_1fr] gap-3 pb-7 last:pb-0 md:block md:pb-0 md:pr-5"
                                >
                                    <span className="next-timeline-node relative z-10 grid size-10 place-items-center rounded-full border border-clinical/30 bg-paper text-clinical">
                                        <Icon className="size-4" strokeWidth={1.7} />
                                    </span>
                                    <div className="md:mt-4">
                                        <p className="lab text-[11px] text-primary">{step.when}</p>
                                        <h3 className="mt-1 text-[17px] leading-snug">{step.title}</h3>
                                        <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">{step.body}</p>
                                    </div>
                                    {i < NEXT_STEPS.length - 1 ? (
                                        <span className="next-timeline-line" aria-hidden="true" />
                                    ) : null}
                                </li>
                            );
                        })}
                    </ol>
                    <div className="mt-7 grid gap-3 md:grid-cols-[1.4fr_1fr]">
                        <p className="rounded-xl border border-hairline bg-cream px-5 py-4 text-[13.5px] leading-relaxed text-ink-2">
                            Your kit adapts as your body changes. Each month, the clinical team reviews your
                            progress before refining the next{' '}
                            <strong className="text-ink">{formatInr(PLAN_PACKAGE_PRICE_INR)} monthly kit</strong>.
                            Pause or stop anytime before the next shipment.
                        </p>
                        <p className="flex items-start gap-2.5 rounded-xl border border-clinical/20 bg-clinical/6 px-5 py-4 text-[13px] leading-relaxed text-ink-2">
                            <LockKeyhole className="mt-0.5 size-4 shrink-0 text-clinical" />
                            <span>
                                <strong className="text-ink">Your data stays private.</strong> It is encrypted and used
                                only by the clinical team to build and refine your package.
                            </span>
                        </p>
                    </div>
                </section>

                {/* Team */}
                <section id="team" className="scroll-mt-[calc(var(--chrome-top-h)_+_132px)] bg-cream/70 py-10 sm:py-14">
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

                {/* Reviews */}
                <section id="reviews" className="scroll-mt-[calc(var(--chrome-top-h)_+_132px)] bg-cream/70 py-10 sm:py-14">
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
                <section id="faq" className="mx-auto max-w-3xl scroll-mt-[calc(var(--chrome-top-h)_+_132px)] px-6 py-10 sm:py-14">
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
                            <div data-buy-block className="mt-7 flex flex-col items-center gap-3">
                                <PlanCheckoutButton
                                    bloodOption={bloodOption}
                                        promoCode={promo?.code ?? null}
                                    userName={user?.name || ''}
                                    phoneNumber={user?.phoneNumber || ''}
                                    isLoggedIn={!!user}
                                    onNeedLogin={needLogin}
                                    className="inline-flex items-center justify-center gap-2 h-auto rounded-full bg-primary px-7 py-4 text-[16px] font-medium text-primary-foreground shadow transition-transform hover:-translate-y-0.5 hover:bg-primary-hover active:translate-y-0 tap disabled:opacity-50"
                                >
                                    Buy Now
                                    <ArrowRight className="size-4" />
                                </PlanCheckoutButton>
                                <ReviewsPill dark />
                                <p className="text-[13px] text-cream/70">
                                    Total today · {formatInr(payableAmount)}
                                    {promo ? ` · ${promo.code} applied` : ''}
                                </p>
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
                        <UveraaLogo size={28} />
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
                                <Link href="/about" className="hover:text-ink">
                                    About us
                                </Link>
                            </li>
                            <li>
                                <Link href="/pricing" className="hover:text-ink">
                                    Pricing
                                </Link>
                            </li>
                            <li>
                                <Link href="/contact" className="hover:text-ink">
                                    Contact
                                </Link>
                            </li>
                        </ul>
                        <div className="mt-4 flex gap-2.5">
                            <a
                                href={SOCIAL_LINKS.instagram}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Uveraa on Instagram"
                                className="grid size-8 place-items-center rounded-full border border-hairline text-ink-2 hover:text-ink"
                            >
                                <Instagram className="size-3.5" />
                            </a>
                            <a
                                href={SOCIAL_LINKS.facebook}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Uveraa on Facebook"
                                className="grid size-8 place-items-center rounded-full border border-hairline text-ink-2 hover:text-ink"
                            >
                                <Facebook className="size-3.5" />
                            </a>
                        </div>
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
                                <Link href="/privacy" className="hover:text-ink">
                                    Privacy
                                </Link>
                            </li>
                            <li>
                                <Link href="/terms" className="hover:text-ink">
                                    Terms
                                </Link>
                            </li>
                            <li>
                                <Link href="/refund" className="hover:text-ink">
                                    Refund policy
                                </Link>
                            </li>
                        </ul>
                    </div>
                </div>
                <p className="mx-auto max-w-[1120px] px-6 pb-8 text-[12px] text-muted-foreground">
                    Not intended to diagnose, treat, cure or prevent any disease. Blood work fulfilled via Thyrocare.
                </p>
            </footer>

            {/* Phones only: the total and Buy Now, kept at the bottom edge until the real ones are on screen. */}
            <div
                aria-hidden={buyBlockInView}
                className={`fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-paper/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_30px_-20px_rgba(25,21,16,0.55)] backdrop-blur-sm transition-transform duration-300 md:hidden ${
                    buyBlockInView ? 'pointer-events-none translate-y-full' : 'translate-y-0'
                }`}
            >
                <div className="mx-auto flex max-w-[480px] items-baseline justify-between gap-3">
                    <span className="text-[13px] text-ink-2">Total today</span>
                    <span className="flex items-baseline gap-2">
                        {promo && (
                            <span className="lab text-[13px] text-muted-foreground line-through">
                                {formatInr(totalAmount)}
                            </span>
                        )}
                        <span className="lab text-[22px] leading-none text-clinical">{formatInr(payableAmount)}</span>
                    </span>
                </div>
                <div className="mx-auto max-w-[480px]">
                    <PlanCheckoutButton
                        bloodOption={bloodOption}
                        promoCode={promo?.code ?? null}
                        userName={user?.name || ''}
                        phoneNumber={user?.phoneNumber || ''}
                        isLoggedIn={!!user}
                        onNeedLogin={needLogin}
                        className={kitCtaClass}
                    >
                        Buy Now <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                    </PlanCheckoutButton>
                </div>
            </div>

            <FounderVideoButton />

            <LoginModal
                isOpen={loginOpen}
                onClose={() => setLoginOpen(false)}
                redirectPath="/plan"
            />

            {/* Soft nudge if somehow landed without session after auth settles */}
            {!authLoading && !user ? (
                <div className="fixed bottom-4 inset-x-0 z-40 hidden justify-center px-4 pointer-events-none md:flex">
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

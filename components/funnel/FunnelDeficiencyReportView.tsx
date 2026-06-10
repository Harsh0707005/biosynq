'use client';

import { useEffect, useState, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { DeficiencyForUI } from '@/lib/assessment/preliminaryLlmPack';

// ── design tokens ───────────────────────────────────────────────────────────

const FD = '#111111';
const FM = '#FF4800';
const FL = '#1B5E3F';
const FXL = '#F4F4F4';
const GLD = '#FF4800';
const CREAM = '#FFFFFF';
const PARCH = '#F4F4F4';
const WH = '#FFFFFF';
const INK_M = '#111111';
const INK_S = '#666666';
const INK_XS = '#999999';
const ROSE = '#B84040';
const ROSE_L = '#FAE8E8';
const AMB = '#FF4800';
const AMB_L = '#FFF5F0';

function scoreWord(s: number) {
    if (s >= 75) return 'Thriving';
    if (s >= 55) return 'Developing';
    if (s >= 40) return 'Needs Attention';
    return 'Below Baseline';
}
function scoreInterp(s: number) {
    if (s >= 75) return 'Strong biological foundation';
    if (s >= 55) return 'Functional — not yet thriving';
    if (s >= 40) return 'Multiple systems under strain';
    return 'Significant deficiency signals';
}
function scoreCol(s: number) {
    if (s >= 70) return FL;
    if (s >= 50) return AMB;
    return '#E57373';
}
function barCol(s: number) {
    if (s >= 70) return '#1B5E3F';
    if (s >= 50) return '#FF4800';
    return '#E57373';
}
function sevLabel(sev: string) {
    if (sev === 'high') return 'High';
    if (sev === 'low') return 'Possible';
    return 'Moderate';
}
function sevBadge(sev: string): React.CSSProperties {
    if (sev === 'high') return { background: ROSE_L, color: ROSE };
    if (sev === 'low') return { background: '#F4F4F4', color: '#888888' };
    return { background: AMB_L, color: AMB };
}

/** Outer = transition + clip; inner = scroll (fixes flex/min-height clipping). */
function ReportSlide({ active, children }: { active: boolean; children: ReactNode }) {
    return (
        <div
            style={{
                position: 'absolute',
                inset: 0,
                zIndex: active ? 4 : 0,
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                opacity: active ? 1 : 0,
                pointerEvents: active ? 'all' : 'none',
                transform: active ? 'translateX(0)' : 'translateX(48px)',
                transition:
                    'opacity 0.38s cubic-bezier(0.4, 0, 0.2, 1), transform 0.38s cubic-bezier(0.4, 0, 0.2, 1)',
            }}
        >
            <div
                className="uv-report-slide"
                style={{
                    flex: 1,
                    minHeight: 0,
                    overflowY: 'auto',
                    overflowX: 'hidden',
                    WebkitOverflowScrolling: 'touch',
                    overscrollBehavior: 'contain',
                    padding: '16px 16px max(28px, env(safe-area-inset-bottom, 0px))',
                    boxSizing: 'border-box',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                }}
            >
                <div
                    style={{
                        flexShrink: 0,
                        width: '100%',
                        maxWidth: 480,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'stretch',
                    }}
                >
                    {children}
                </div>
            </div>
        </div>
    );
}

export type FunnelDeficiencyReportViewProps = {
    userName: string;
    deficiencies: DeficiencyForUI[];
    overallSummary?: string;
    bodyScore: number | null;
    /** Same shape as funnel: display label → score (e.g. Energy → 72) */
    domainScores: Record<string, number>;
    /** When false, CTA is shown disabled (admin preview). */
    showCta?: boolean;
    /** Optional banner above the report (e.g. admin). */
    previewBanner?: ReactNode;
};

/**
 * Full provisional deficiency report UI — pixel-aligned with app/funnel/deficiencies/page.tsx
 * (cover through CTA). Used by funnel and admin IPD preview.
 */
export default function FunnelDeficiencyReportView({
    userName,
    deficiencies,
    overallSummary,
    bodyScore,
    domainScores,
    showCta = true,
    previewBanner,
}: FunnelDeficiencyReportViewProps) {
    const router = useRouter();
    const [barsVisible, setBarsVisible] = useState(false);
    const [slideIndex, setSlideIndex] = useState(0);
    const touchStartX = useRef<number | null>(null);

    let _s = 0;
    const COVER_I = _s++;
    const SCORE_I = bodyScore != null ? _s++ : -1;
    const DEF_I = deficiencies.length > 0 ? _s++ : -1;
    const SUPP_I = deficiencies.length > 0 ? _s++ : -1;
    const BLOOD_I = _s++;
    const PRICE_I = _s++;
    const CTA_I = _s++;
    const SLIDE_COUNT = _s;
    const SCORE_NAV_INDEX = bodyScore != null ? SCORE_I : -1;

    useEffect(() => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href =
            'https://fonts.googleapis.com/css2?family=DM+Serif+Display:ital,wght@0,400;0,700;1,400&family=DM+Sans:wght@400;500;600;700&family=DM+Mono:wght@400;500&display=swap';
        document.head.appendChild(link);
        return () => {
            document.head.removeChild(link);
        };
    }, []);

    useEffect(() => {
        setSlideIndex((i) => Math.min(i, SLIDE_COUNT - 1));
    }, [SLIDE_COUNT]);

    useEffect(() => {
        if (SCORE_NAV_INDEX < 0) {
            setBarsVisible(false);
            return;
        }
        if (slideIndex === SCORE_NAV_INDEX) {
            setBarsVisible(false);
            const t = setTimeout(() => setBarsVisible(true), 250);
            return () => clearTimeout(t);
        }
        setBarsVisible(false);
    }, [slideIndex, SCORE_NAV_INDEX]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                setSlideIndex((i) => Math.min(i + 1, SLIDE_COUNT - 1));
            }
            if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                setSlideIndex((i) => Math.max(i - 1, 0));
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [SLIDE_COUNT]);

    const parts = userName.trim().split(/\s+/);
    const firstName = parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0] ?? '';
    const lastName = parts.length > 1 ? parts[parts.length - 1] : '';
    const score = bodyScore ?? 0;
    const domains = Object.entries(domainScores);
    const highCount = deficiencies.filter(d => d.severity === 'high').length;

    const panel: React.CSSProperties = {
        width: '100%',
        maxWidth: 480,
        background: CREAM,
        borderRadius: 14,
        overflow: 'hidden',
        boxShadow: '0 20px 60px rgba(0,0,0,0.15)',
        border: '1px solid #E8E8E8',
    };
    const panelDark: React.CSSProperties = {
        width: '100%',
        maxWidth: 480,
        background: FD,
        borderRadius: 14,
        overflow: 'hidden',
        position: 'relative',
        boxShadow: '0 20px 60px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.07)',
    };
    const cp: React.CSSProperties = { padding: '24px 20px' };
    const eyebrow: React.CSSProperties = {
        fontFamily: "'DM Sans', sans-serif",
        fontSize: 10,
        fontWeight: 700,
        letterSpacing: '0.22em',
        textTransform: 'uppercase',
        color: FM,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        marginBottom: 6,
    };
    const secTitle: React.CSSProperties = {
        fontFamily: "'DM Serif Display', serif",
        fontSize: 22,
        fontWeight: 400,
        color: '#111111',
        letterSpacing: '-0.01em',
        marginBottom: 5,
        lineHeight: 1.25,
    };
    const secSub: React.CSSProperties = {
        fontFamily: "'DM Sans', sans-serif",
        fontSize: 13,
        color: INK_S,
        marginBottom: 18,
        lineHeight: 1.6,
    };
    const rule: React.CSSProperties = { height: 1, background: 'rgba(0,0,0,0.1)', marginBottom: 18 };
    const darkBg = (
        <>
            <div
                style={{
                    position: 'absolute',
                    inset: 0,
                    background:
                        'radial-gradient(ellipse 65% 60% at 95% 105%, rgba(255,72,0,0.15) 0%, transparent 55%), radial-gradient(ellipse 45% 50% at -5% -5%, rgba(255,72,0,0.06) 0%, transparent 55%)',
                    pointerEvents: 'none',
                }}
            />
            <div
                style={{
                    position: 'absolute',
                    inset: 0,
                    opacity: 0.03,
                    backgroundImage:
                        'linear-gradient(rgba(255,255,255,0.6) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,0.6) 1px,transparent 1px)',
                    backgroundSize: '40px 40px',
                    pointerEvents: 'none',
                }}
            />
        </>
    );

    const navTitle =
        slideIndex === COVER_I
            ? 'Introduction'
            : SCORE_I >= 0 && slideIndex === SCORE_I
              ? 'Provisional Body Score'
              : DEF_I >= 0 && slideIndex === DEF_I
                ? 'What Is Missing'
                : SUPP_I >= 0 && slideIndex === SUPP_I
                  ? 'Supplement Preview'
                  : slideIndex === BLOOD_I
                    ? 'What Blood Work Changes'
                    : slideIndex === PRICE_I
                      ? 'Estimated Plan Range'
                      : 'Complete Picture';

    const isLastSlide = slideIndex === SLIDE_COUNT - 1;

    return (
        <>
            <style>{`
@keyframes uv-pulse{0%,100%{opacity:1}50%{opacity:.35}}
.uv-report-slide::-webkit-scrollbar{display:none}
`}</style>
            <div
                style={{
                    minHeight: '100dvh',
                    height: '100dvh',
                    maxHeight: '100dvh',
                    background: FD,
                    fontFamily: "'DM Sans',sans-serif",
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                }}
            >
                {previewBanner ? <div style={{ flexShrink: 0 }}>{previewBanner}</div> : null}

                <div
                    style={{
                        flexShrink: 0,
                        zIndex: 10,
                        height: 52,
                        background: FD,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0 16px',
                        borderBottom: '1px solid rgba(255,255,255,0.06)',
                    }}
                >
                    <span
                        style={{
                            fontFamily: "'DM Sans',sans-serif",
                            fontSize: 13,
                            fontWeight: 800,
                            letterSpacing: '0.2em',
                            textTransform: 'uppercase',
                            color: 'rgba(255,255,255,0.5)',
                        }}
                    >
                        Uveraa
                    </span>
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            background: 'rgba(255,72,0,0.12)',
                            border: '1px solid rgba(255,72,0,0.28)',
                            borderRadius: 100,
                            padding: '4px 10px',
                        }}
                    >
                        <div
                            style={{
                                width: 5,
                                height: 5,
                                borderRadius: '50%',
                                background: GLD,
                                animation: 'uv-pulse 2s infinite',
                            }}
                        />
                        <span
                            style={{
                                fontFamily: "'DM Sans',sans-serif",
                                fontSize: 9,
                                fontWeight: 700,
                                letterSpacing: '0.1em',
                                textTransform: 'uppercase',
                                color: GLD,
                            }}
                        >
                            Questionnaire Only
                        </span>
                    </div>
                </div>

                <div
                    style={{
                        flexShrink: 0,
                        height: 36,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        background: 'rgba(0,0,0,0.15)',
                        borderBottom: '1px solid rgba(255,255,255,0.04)',
                    }}
                >
                    {Array.from({ length: SLIDE_COUNT }, (_, di) => {
                        const done = di < slideIndex;
                        const active = di === slideIndex;
                        return (
                            <button
                                key={di}
                                type="button"
                                aria-label={`Go to slide ${di + 1}`}
                                onClick={() => setSlideIndex(di)}
                                style={{
                                    width: active ? 22 : 6,
                                    height: 6,
                                    borderRadius: active ? 3 : '50%',
                                    border: 'none',
                                    padding: 0,
                                    cursor: 'pointer',
                                    background: done ? FL : active ? GLD : 'rgba(255,255,255,0.14)',
                                    transition: 'all 0.35s ease',
                                }}
                            />
                        );
                    })}
                </div>

                <div
                    style={{
                        flex: 1,
                        position: 'relative',
                        minHeight: 0,
                        overflow: 'hidden',
                    }}
                    onTouchStart={e => {
                        touchStartX.current = e.touches[0].clientX;
                    }}
                    onTouchEnd={e => {
                        const start = touchStartX.current;
                        if (start == null) return;
                        const dx = start - e.changedTouches[0].clientX;
                        if (Math.abs(dx) > 55) {
                            setSlideIndex(i =>
                                dx > 0 ? Math.min(i + 1, SLIDE_COUNT - 1) : Math.max(i - 1, 0),
                            );
                        }
                        touchStartX.current = null;
                    }}
                >
                    {/* ─── 1: COVER ─── */}
                    <ReportSlide active={slideIndex === COVER_I}>
                    <div style={panelDark}>
                        {darkBg}
                        <div style={{ position: 'relative', zIndex: 1, ...cp }}>
                            <div
                                style={{
                                    fontFamily: "'DM Sans',sans-serif",
                                    fontSize: 10,
                                    fontWeight: 700,
                                    letterSpacing: '0.22em',
                                    textTransform: 'uppercase',
                                    color: 'rgba(255,255,255,0.3)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    marginBottom: 18,
                                }}
                            >
                                Provisional Deficiency Report
                            </div>

                            <div
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 7,
                                    background: 'rgba(255,72,0,0.13)',
                                    border: '1px solid rgba(255,72,0,0.28)',
                                    borderRadius: 100,
                                    padding: '5px 12px',
                                    marginBottom: 18,
                                }}
                            >
                                <div
                                    style={{
                                        width: 5,
                                        height: 5,
                                        borderRadius: '50%',
                                        background: GLD,
                                        animation: 'uv-pulse 2s infinite',
                                    }}
                                />
                                <span
                                    style={{
                                        fontFamily: "'DM Sans',sans-serif",
                                        fontSize: 9.5,
                                        fontWeight: 700,
                                        letterSpacing: '0.1em',
                                        textTransform: 'uppercase',
                                        color: GLD,
                                    }}
                                >
                                    Not a diagnosis · Blood work required
                                </span>
                            </div>

                            <div
                                style={{
                                    fontFamily: "'DM Serif Display',serif",
                                    fontSize: 42,
                                    fontWeight: 400,
                                    color: WH,
                                    lineHeight: 1.05,
                                    marginBottom: 8,
                                }}
                            >
                                {firstName}
                                <br />
                                <em style={{ color: GLD, fontStyle: 'italic' }}>{lastName}</em>
                            </div>
                            <div
                                style={{
                                    fontFamily: "'DM Sans',sans-serif",
                                    fontSize: 13,
                                    fontWeight: 600,
                                    color: 'rgba(255,255,255,0.42)',
                                    letterSpacing: '0.06em',
                                    marginBottom: 28,
                                }}
                            >
                                The full picture lives in your blood.
                            </div>

                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 28 }}>
                                {deficiencies.length > 0 && (
                                    <span
                                        style={{
                                            fontFamily: "'DM Sans',sans-serif",
                                            fontSize: 10.5,
                                            fontWeight: 500,
                                            color: 'rgba(255,255,255,0.46)',
                                            background: 'rgba(255,255,255,0.06)',
                                            border: '1px solid rgba(255,255,255,0.1)',
                                            borderRadius: 100,
                                            padding: '5px 12px',
                                        }}
                                    >
                                        {deficiencies.length} Deficiency Signals
                                    </span>
                                )}
                                {highCount > 0 && (
                                    <span
                                        style={{
                                            fontFamily: "'DM Sans',sans-serif",
                                            fontSize: 10.5,
                                            fontWeight: 500,
                                            color: 'rgba(255,255,255,0.46)',
                                            background: 'rgba(255,255,255,0.06)',
                                            border: '1px solid rgba(255,255,255,0.1)',
                                            borderRadius: 100,
                                            padding: '5px 12px',
                                        }}
                                    >
                                        {highCount} High Priority
                                    </span>
                                )}
                                {bodyScore != null && (
                                    <span
                                        style={{
                                            fontFamily: "'DM Sans',sans-serif",
                                            fontSize: 10.5,
                                            fontWeight: 500,
                                            color: 'rgba(255,255,255,0.46)',
                                            background: 'rgba(255,255,255,0.06)',
                                            border: '1px solid rgba(255,255,255,0.1)',
                                            borderRadius: 100,
                                            padding: '5px 12px',
                                        }}
                                    >
                                        Score {bodyScore}/100
                                    </span>
                                )}
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                <div
                                    style={{
                                        background: 'rgba(255,255,255,0.05)',
                                        border: '1px solid rgba(255,255,255,0.08)',
                                        borderRadius: 10,
                                        padding: '14px 16px',
                                    }}
                                >
                                    <div
                                        style={{
                                            fontFamily: "'DM Sans',sans-serif",
                                            fontSize: 9,
                                            fontWeight: 700,
                                            letterSpacing: '0.14em',
                                            textTransform: 'uppercase',
                                            color: 'rgba(255,255,255,0.3)',
                                            marginBottom: 5,
                                        }}
                                    >
                                        What&apos;s inside
                                    </div>
                                    <div
                                        style={{
                                            fontFamily: "'DM Sans',sans-serif",
                                            fontSize: 12,
                                            fontWeight: 500,
                                            color: 'rgba(255,255,255,0.6)',
                                            lineHeight: 1.6,
                                        }}
                                    >
                                        Provisional score · Deficiency signals · Supplement preview · Estimated plan range
                                    </div>
                                </div>
                                <div
                                    style={{
                                        background: 'rgba(255,255,255,0.05)',
                                        border: '1px solid rgba(255,255,255,0.08)',
                                        borderRadius: 10,
                                        padding: '14px 16px',
                                    }}
                                >
                                    <div
                                        style={{
                                            fontFamily: "'DM Sans',sans-serif",
                                            fontSize: 9,
                                            fontWeight: 700,
                                            letterSpacing: '0.14em',
                                            textTransform: 'uppercase',
                                            color: 'rgba(255,255,255,0.3)',
                                            marginBottom: 5,
                                        }}
                                    >
                                        Based on
                                    </div>
                                    <div
                                        style={{
                                            fontFamily: "'DM Sans',sans-serif",
                                            fontSize: 12,
                                            fontWeight: 500,
                                            color: 'rgba(255,255,255,0.6)',
                                            lineHeight: 1.6,
                                        }}
                                    >
                                        Your questionnaire responses, symptom patterns, and dietary profile
                                    </div>
                                </div>
                                <div
                                    style={{
                                        background: 'rgba(255,72,0,0.1)',
                                        border: '1px solid rgba(255,72,0,0.22)',
                                        borderRadius: 10,
                                        padding: '14px 16px',
                                    }}
                                >
                                    <div
                                        style={{
                                            fontFamily: "'DM Sans',sans-serif",
                                            fontSize: 9,
                                            fontWeight: 700,
                                            letterSpacing: '0.14em',
                                            textTransform: 'uppercase',
                                            color: 'rgba(255,72,0,0.6)',
                                            marginBottom: 5,
                                        }}
                                    >
                                        Important
                                    </div>
                                    <div
                                        style={{
                                            fontFamily: "'DM Sans',sans-serif",
                                            fontSize: 12,
                                            fontWeight: 500,
                                            color: 'rgba(255,255,255,0.5)',
                                            lineHeight: 1.6,
                                        }}
                                    >
                                        Every signal here is an estimate. Blood work will confirm, refine, or revise all of it.
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                    </ReportSlide>

                    {/* ─── 2: BODY SCORE ─── */}
                    {bodyScore != null && (
                        <ReportSlide active={slideIndex === SCORE_I}>
                        <div style={panel}>
                            <div
                                style={{
                                    background: 'rgba(255,72,0,0.1)',
                                    borderBottom: '1px solid rgba(255,72,0,0.2)',
                                    padding: '10px 16px',
                                    fontFamily: "'DM Sans',sans-serif",
                                    fontSize: 10.5,
                                    color: AMB,
                                    lineHeight: 1.5,
                                }}
                            >
                                ⚠ Provisional estimate — all scores are questionnaire-based. Blood work recalculates every number with precision.
                            </div>
                            <div style={cp}>
                                <div style={eyebrow}>01</div>
                                <div style={secTitle}>Your Provisional Body Score</div>
                                {overallSummary && (
                                    <div style={{ ...secSub, marginBottom: 10 }}>{overallSummary}</div>
                                )}
                                {!overallSummary && (
                                    <div style={secSub}>
                                        Built from symptom responses and lifestyle inputs. Shows direction — not diagnostic precision.
                                    </div>
                                )}
                                <div style={rule} />

                                <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start', marginBottom: 16 }}>
                                    <div style={{ flexShrink: 0, textAlign: 'center' }}>
                                        <div
                                            style={{
                                                width: 110,
                                                height: 110,
                                                borderRadius: '50%',
                                                background: `conic-gradient(${scoreCol(score)} 0% ${score}%, ${PARCH} ${score}% 100%)`,
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                position: 'relative',
                                                margin: '0 auto 8px',
                                            }}
                                        >
                                            <div
                                                style={{
                                                    position: 'absolute',
                                                    inset: 12,
                                                    borderRadius: '50%',
                                                    background: CREAM,
                                                }}
                                            />
                                            <div style={{ position: 'relative', zIndex: 1, textAlign: 'center' }}>
                                                <div
                                                    style={{
                                                        fontFamily: "'DM Serif Display',serif",
                                                        fontSize: 34,
                                                        fontWeight: 400,
                                                        color: '#111111',
                                                        lineHeight: 1,
                                                    }}
                                                >
                                                    {score}
                                                </div>
                                                <div
                                                    style={{
                                                        fontFamily: "'DM Sans',sans-serif",
                                                        fontSize: 10,
                                                        color: INK_XS,
                                                    }}
                                                >
                                                    /100
                                                </div>
                                            </div>
                                        </div>
                                        <div
                                            style={{
                                                fontFamily: "'DM Sans',sans-serif",
                                                fontSize: 9.5,
                                                fontWeight: 700,
                                                letterSpacing: '0.12em',
                                                textTransform: 'uppercase',
                                                color: scoreCol(score),
                                                marginBottom: 4,
                                            }}
                                        >
                                            {scoreWord(score)}
                                        </div>
                                        <div
                                            style={{
                                                fontFamily: "'DM Serif Display',serif",
                                                fontStyle: 'italic',
                                                fontSize: 11.5,
                                                color: INK_S,
                                            }}
                                        >
                                            {scoreInterp(score)}
                                        </div>
                                        <div
                                            style={{
                                                marginTop: 10,
                                                background: AMB_L,
                                                border: '1px solid rgba(255,72,0,0.22)',
                                                borderRadius: 7,
                                                padding: '8px 10px',
                                                fontFamily: "'DM Sans',sans-serif",
                                                fontSize: 10,
                                                color: AMB,
                                                lineHeight: 1.5,
                                                textAlign: 'center',
                                            }}
                                        >
                                            ⚠ Provisional.
                                            <br />
                                            Blood work gives the true score.
                                        </div>
                                    </div>

                                    {domains.length > 0 && (
                                        <div style={{ flex: 1 }}>
                                            <div
                                                style={{
                                                    display: 'grid',
                                                    gridTemplateColumns: '1fr 32px 64px',
                                                    gap: 8,
                                                    paddingBottom: 6,
                                                    borderBottom: '1px solid rgba(0,0,0,0.08)',
                                                    marginBottom: 2,
                                                }}
                                            >
                                                {['Domain', 'Est.', 'Signal'].map(h => (
                                                    <div
                                                        key={h}
                                                        style={{
                                                            fontFamily: "'DM Sans',sans-serif",
                                                            fontSize: 9.5,
                                                            fontWeight: 700,
                                                            letterSpacing: '0.1em',
                                                            textTransform: 'uppercase',
                                                            color: INK_XS,
                                                            textAlign: h === 'Est.' ? 'right' : 'left',
                                                        }}
                                                    >
                                                        {h}
                                                    </div>
                                                ))}
                                            </div>
                                            {domains.map(([label, val], i) => (
                                                <div
                                                    key={label}
                                                    style={{
                                                        display: 'grid',
                                                        gridTemplateColumns: '1fr 32px 64px',
                                                        alignItems: 'center',
                                                        gap: 8,
                                                        padding: '7px 0',
                                                        borderBottom:
                                                            i < domains.length - 1 ? '1px solid rgba(0,0,0,0.06)' : 'none',
                                                    }}
                                                >
                                                    <div
                                                        style={{
                                                            fontFamily: "'DM Sans',sans-serif",
                                                            fontSize: 11,
                                                            fontWeight: 500,
                                                            color: INK_M,
                                                        }}
                                                    >
                                                        {label}
                                                    </div>
                                                    <div
                                                        style={{
                                                            fontFamily: "'DM Serif Display',serif",
                                                            fontSize: 14,
                                                            textAlign: 'right',
                                                            color: barCol(val),
                                                        }}
                                                    >
                                                        ~{val}
                                                    </div>
                                                    <div
                                                        style={{
                                                            height: 4,
                                                            background: PARCH,
                                                            borderRadius: 100,
                                                            overflow: 'hidden',
                                                        }}
                                                    >
                                                        <div
                                                            style={{
                                                                height: '100%',
                                                                borderRadius: 100,
                                                                background: barCol(val),
                                                                width: barsVisible ? `${val}%` : '0%',
                                                                transition: `width 1.3s cubic-bezier(0.4,0,0.2,1) ${i * 0.12}s`,
                                                            }}
                                                        />
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                                <div
                                    style={{
                                        fontFamily: "'DM Sans',sans-serif",
                                        fontSize: 10,
                                        color: INK_XS,
                                        fontStyle: 'italic',
                                    }}
                                >
                                    ~ prefix = estimated. Blood work replaces all estimates with actuals.
                                </div>
                            </div>
                        </div>
                        </ReportSlide>
                    )}

                    {/* ─── 3: DEFICIENCY SIGNALS ─── */}
                    {deficiencies.length > 0 && (
                        <ReportSlide active={slideIndex === DEF_I}>
                        <div style={panel}>
                            <div style={cp}>
                                <div style={eyebrow}>02</div>
                                <div style={secTitle}>What Your Profile Is Missing</div>
                                <div style={secSub}>
                                    Nutrient gaps most commonly associated with your symptom pattern. Likelihood reflects signal strength — not a confirmed result.
                                </div>
                                <div style={rule} />
                                <div
                                    style={{
                                        borderRadius: 10,
                                        overflow: 'hidden',
                                        border: '1px solid rgba(0,0,0,0.1)',
                                    }}
                                >
                                    {deficiencies.map((def, i) => (
                                        <div
                                            key={def.name}
                                            style={{
                                                padding: '14px 16px',
                                                borderBottom:
                                                    i < deficiencies.length - 1 ? '1px solid rgba(0,0,0,0.06)' : 'none',
                                                background: i % 2 === 1 ? 'rgba(0,0,0,0.02)' : WH,
                                                display: 'flex',
                                                flexDirection: 'column',
                                                gap: 5,
                                            }}
                                        >
                                            <div
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    gap: 8,
                                                }}
                                            >
                                                <div
                                                    style={{
                                                        fontFamily: "'DM Sans',sans-serif",
                                                        fontSize: 13,
                                                        fontWeight: 700,
                                                        color: INK_M,
                                                    }}
                                                >
                                                    {def.name}
                                                </div>
                                                <span
                                                    style={{
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: 4,
                                                        padding: '3px 10px',
                                                        borderRadius: 100,
                                                        fontFamily: "'DM Sans',sans-serif",
                                                        fontSize: 9,
                                                        fontWeight: 700,
                                                        letterSpacing: '0.08em',
                                                        textTransform: 'uppercase',
                                                        whiteSpace: 'nowrap',
                                                        flexShrink: 0,
                                                        ...sevBadge(def.severity),
                                                    }}
                                                >
                                                    <span
                                                        style={{
                                                            width: 4,
                                                            height: 4,
                                                            borderRadius: '50%',
                                                            background: 'currentColor',
                                                            display: 'inline-block',
                                                        }}
                                                    />
                                                    {sevLabel(def.severity)}
                                                </span>
                                            </div>
                                            <div
                                                style={{
                                                    fontFamily: "'DM Serif Display',serif",
                                                    fontStyle: 'italic',
                                                    fontSize: 12,
                                                    color: INK_S,
                                                    lineHeight: 1.55,
                                                }}
                                            >
                                                {def.explanation || def.description}
                                            </div>
                                            <div
                                                style={{
                                                    fontFamily: "'DM Sans',sans-serif",
                                                    fontSize: 10.5,
                                                    color: FM,
                                                    fontWeight: 600,
                                                }}
                                            >
                                                🔬 Blood confirms exact levels and corrective dose
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                        </ReportSlide>
                    )}

                    {/* ─── 4: SUPPLEMENT PREVIEW ─── */}
                    {deficiencies.length > 0 && (
                        <ReportSlide active={slideIndex === SUPP_I}>
                        <div style={panel}>
                            <div style={cp}>
                                <div style={eyebrow}>03</div>
                                <div style={secTitle}>Your Provisional Supplement Preview</div>
                                <div style={secSub}>
                                    Provisionally indicated supplements based on your profile. Dosage is locked — getting it wrong without blood data is worse than not supplementing at all.
                                </div>
                                <div style={rule} />
                                <div
                                    style={{
                                        borderRadius: 10,
                                        overflow: 'hidden',
                                        border: '1px solid rgba(0,0,0,0.1)',
                                    }}
                                >
                                    <div
                                        style={{
                                            background: '#111111',
                                            padding: '12px 16px',
                                            display: 'grid',
                                            gridTemplateColumns: '1fr auto',
                                            gap: 12,
                                        }}
                                    >
                                        {['Supplement', 'Dosage'].map(h => (
                                            <div
                                                key={h}
                                                style={{
                                                    fontFamily: "'DM Sans',sans-serif",
                                                    fontSize: 9.5,
                                                    fontWeight: 700,
                                                    letterSpacing: '0.12em',
                                                    textTransform: 'uppercase',
                                                    color: 'rgba(255,255,255,0.42)',
                                                    textAlign: h === 'Dosage' ? 'right' : 'left',
                                                }}
                                            >
                                                {h}
                                            </div>
                                        ))}
                                    </div>
                                    {deficiencies.map((def, i) => (
                                        <div
                                            key={def.name}
                                            style={{
                                                padding: '14px 16px',
                                                borderBottom:
                                                    i < deficiencies.length - 1 ? '1px solid rgba(0,0,0,0.06)' : 'none',
                                                background: i % 2 === 1 ? 'rgba(0,0,0,0.02)' : WH,
                                            }}
                                        >
                                            <div
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'flex-start',
                                                    justifyContent: 'space-between',
                                                    gap: 10,
                                                    marginBottom: 6,
                                                }}
                                            >
                                                <div>
                                                    <div
                                                        style={{
                                                            fontFamily: "'DM Sans',sans-serif",
                                                            fontSize: 13,
                                                            fontWeight: 700,
                                                            color: INK_M,
                                                        }}
                                                    >
                                                        {def.name}
                                                    </div>
                                                    <div
                                                        style={{
                                                            fontFamily: "'DM Serif Display',serif",
                                                            fontStyle: 'italic',
                                                            fontSize: 11,
                                                            color: INK_XS,
                                                            marginTop: 2,
                                                        }}
                                                    >
                                                        Supports daily nutrient balance
                                                    </div>
                                                </div>
                                                <span
                                                    style={{
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: 4,
                                                        padding: '3px 9px',
                                                        borderRadius: 100,
                                                        fontFamily: "'DM Sans',sans-serif",
                                                        fontSize: 9,
                                                        fontWeight: 700,
                                                        letterSpacing: '0.06em',
                                                        textTransform: 'uppercase',
                                                        whiteSpace: 'nowrap',
                                                        flexShrink: 0,
                                                        ...sevBadge(def.severity),
                                                    }}
                                                >
                                                    {sevLabel(def.severity)}
                                                </span>
                                            </div>
                                            <div
                                                style={{
                                                    fontFamily: "'DM Sans',sans-serif",
                                                    fontSize: 11.5,
                                                    color: INK_S,
                                                    lineHeight: 1.55,
                                                    marginBottom: 8,
                                                }}
                                            >
                                                {def.description}
                                            </div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                <div
                                                    style={{
                                                        fontFamily: "'DM Sans',sans-serif",
                                                        fontSize: 10,
                                                        fontWeight: 600,
                                                        letterSpacing: '0.08em',
                                                        textTransform: 'uppercase',
                                                        color: INK_XS,
                                                    }}
                                                >
                                                    Dosage
                                                </div>
                                                <div
                                                    style={{
                                                        fontFamily: "'DM Sans',sans-serif",
                                                        fontSize: 12,
                                                        color: INK_XS,
                                                    }}
                                                >
                                                    🔒 ——
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                    <div
                                        style={{
                                            background: PARCH,
                                            borderTop: '1px solid rgba(0,0,0,0.08)',
                                            padding: '12px 16px',
                                        }}
                                    >
                                        <div
                                            style={{
                                                fontFamily: "'DM Sans',sans-serif",
                                                fontSize: 12,
                                                color: INK_M,
                                                marginBottom: 3,
                                            }}
                                        >
                                            <strong style={{ color: '#111111' }}>{deficiencies.length} provisional supplements</strong>{' '}
                                            shown · Final count confirmed by blood work
                                        </div>
                                        <div
                                            style={{
                                                fontFamily: "'DM Serif Display',serif",
                                                fontStyle: 'italic',
                                                fontSize: 11,
                                                color: INK_XS,
                                            }}
                                        >
                                            Dosage, timing &amp; combinations locked until labs are in
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                        </ReportSlide>
                    )}

                    {/* ─── 5: WHAT BLOOD WORK CHANGES ─── */}
                    <ReportSlide active={slideIndex === BLOOD_I}>
                    <div style={panel}>
                        <div style={cp}>
                            <div style={eyebrow}>04</div>
                            <div style={secTitle}>What Blood Work Changes</div>
                            <div style={secSub}>
                                This questionnaire gives direction. Blood work gives precision. Here&apos;s exactly what unlocks once we have your labs.
                            </div>
                            <div style={rule} />
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                {[
                                    {
                                        icon: '🎯',
                                        title: 'Exact Deficiency Depth',
                                        body: 'Instead of "likely low" — we know the exact ng/mL or pg/mL. That number determines 2,000 IU vs 5,000 IU. Getting this wrong risks over or under-correction.',
                                    },
                                    {
                                        icon: '⚖️',
                                        title: 'Precise Dosage for Every Supplement',
                                        body: 'Blood markers tell us exactly how depleted your reserves are — and whether you need corrective or maintenance dosing for each supplement.',
                                    },
                                    {
                                        icon: '🛡️',
                                        title: 'Safety Mode Activation',
                                        body: 'Blood work may reveal liver, kidney, thyroid, or lipid signals requiring protocol changes — protecting you from combinations harmful without a baseline.',
                                    },
                                    {
                                        icon: '💰',
                                        title: 'Accurate Plan Pricing',
                                        body: 'Final kit price depends on supplements confirmed vs. removed. Blood work may eliminate provisional ones — or reveal additional ones your questionnaire couldn\'t detect.',
                                    },
                                    {
                                        icon: '📈',
                                        title: 'Your True Body Score',
                                        body: `The ${score}/100 above is our best estimate. Blood work gives us Vitamin D, B12, CRP, lipids, thyroid — and a score built on biological truth, not inference.`,
                                    },
                                    {
                                        icon: '🔄',
                                        title: 'Month 2 & 3 Adaptation',
                                        body: 'Without a blood baseline, there is nothing to track and nothing to adapt your Month 2 and Month 3 plans against. Blood work unlocks the adaptive engine.',
                                    },
                                ].map(({ icon, title, body }) => (
                                    <div
                                        key={title}
                                        style={{
                                            background: WH,
                                            border: '1px solid rgba(0,0,0,0.08)',
                                            borderRadius: 10,
                                            padding: 16,
                                            display: 'flex',
                                            gap: 14,
                                            alignItems: 'flex-start',
                                        }}
                                    >
                                        <div style={{ fontSize: 20, flexShrink: 0, marginTop: 1 }}>{icon}</div>
                                        <div>
                                            <div
                                                style={{
                                                    fontFamily: "'DM Sans',sans-serif",
                                                    fontSize: 12.5,
                                                    fontWeight: 700,
                                                    color: '#111111',
                                                    marginBottom: 4,
                                                }}
                                            >
                                                {title}
                                            </div>
                                            <div
                                                style={{
                                                    fontFamily: "'DM Sans',sans-serif",
                                                    fontSize: 11.5,
                                                    color: INK_S,
                                                    lineHeight: 1.6,
                                                }}
                                            >
                                                {body}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                    </ReportSlide>

                    {/* ─── 6: ESTIMATED PLAN RANGE ─── */}
                    <ReportSlide active={slideIndex === PRICE_I}>
                    <div style={panel}>
                        <div style={cp}>
                            <div style={eyebrow}>05</div>
                            <div style={secTitle}>Estimated Plan Range</div>
                            <div style={secSub}>
                                Based on your provisional supplement count. Final price confirmed in your full personalized report — before any payment is required.
                            </div>
                            <div style={rule} />

                            <div
                                style={{
                                    background: FD,
                                    borderRadius: 10,
                                    padding: '22px 20px',
                                    marginBottom: 14,
                                    border: '1px solid rgba(255,255,255,0.07)',
                                }}
                            >
                                <div
                                    style={{
                                        fontFamily: "'DM Sans',sans-serif",
                                        fontSize: 9.5,
                                        fontWeight: 700,
                                        letterSpacing: '0.18em',
                                        textTransform: 'uppercase',
                                        color: 'rgba(255,255,255,0.35)',
                                        marginBottom: 8,
                                    }}
                                >
                                    Estimated Monthly Investment
                                </div>
                                <div
                                    style={{
                                        fontFamily: "'DM Serif Display',serif",
                                        fontSize: 38,
                                        fontWeight: 400,
                                        color: WH,
                                        lineHeight: 1,
                                        marginBottom: 5,
                                    }}
                                >
                                    <sup style={{ fontSize: 16, verticalAlign: 'super' }}>₹</sup>1,800 – ₹3,800
                                </div>
                                <div
                                    style={{
                                        fontFamily: "'DM Sans',sans-serif",
                                        fontSize: 11,
                                        color: 'rgba(255,255,255,0.38)',
                                        marginBottom: 14,
                                    }}
                                >
                                    per month · range based on supplements confirmed by blood work
                                </div>
                                <div
                                    style={{
                                        fontFamily: "'DM Sans',sans-serif",
                                        fontSize: 11.5,
                                        color: 'rgba(255,255,255,0.38)',
                                        lineHeight: 1.65,
                                    }}
                                >
                                    Your questionnaire suggests {deficiencies.length > 0 ? `${deficiencies.length}` : '5–8'}{' '}
                                    supplements may be prescribed. Each one confirmed or removed by your labs directly shifts the final price. You see the exact amount before paying anything.
                                </div>
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                                {[
                                    ['Lower end · ₹1,800', '4–5 confirmed · fewer active deficiencies'],
                                    ['Upper end · ₹3,800', '7–8 confirmed · multiple deficiencies'],
                                    ['Most common for this profile', '₹2,200 – ₹2,900 / month'],
                                ].map(([label, val]) => (
                                    <div
                                        key={label}
                                        style={{
                                            background: WH,
                                            border: '1px solid rgba(0,0,0,0.08)',
                                            borderRadius: 10,
                                            padding: '12px 14px',
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            gap: 10,
                                        }}
                                    >
                                        <div
                                            style={{
                                                fontFamily: "'DM Sans',sans-serif",
                                                fontSize: 10,
                                                fontWeight: 700,
                                                letterSpacing: '0.08em',
                                                textTransform: 'uppercase',
                                                color: INK_S,
                                            }}
                                        >
                                            {label}
                                        </div>
                                        <div
                                            style={{
                                                fontFamily: "'DM Sans',sans-serif",
                                                fontSize: 11.5,
                                                fontWeight: 600,
                                                color: '#111111',
                                                textAlign: 'right',
                                            }}
                                        >
                                            {val}
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                                {[
                                    ['01', 'Blood work confirms supplement count'],
                                    ['02', 'Exact price shown in full report'],
                                    ['03', 'You decide before payment'],
                                ].map(([num, text]) => (
                                    <div
                                        key={num}
                                        style={{
                                            background: FXL,
                                            border: '1px solid rgba(0,0,0,0.08)',
                                            borderRadius: 8,
                                            padding: '12px 10px',
                                            textAlign: 'center',
                                        }}
                                    >
                                        <div
                                            style={{
                                                fontFamily: "'DM Serif Display',serif",
                                                fontSize: 20,
                                                color: '#111111',
                                                marginBottom: 4,
                                            }}
                                        >
                                            {num}
                                        </div>
                                        <div
                                            style={{
                                                fontFamily: "'DM Sans',sans-serif",
                                                fontSize: 10,
                                                color: INK_S,
                                                lineHeight: 1.4,
                                            }}
                                        >
                                            {text}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                    </ReportSlide>

                    {/* ─── 7: CTA ─── */}
                    <ReportSlide active={slideIndex === CTA_I}>
                    <div style={panelDark}>
                        {darkBg}
                        <div style={{ position: 'relative', zIndex: 1, padding: '36px 24px', textAlign: 'center' }}>
                            <div
                                style={{
                                    fontFamily: "'DM Sans',sans-serif",
                                    fontSize: 9.5,
                                    fontWeight: 700,
                                    letterSpacing: '0.2em',
                                    textTransform: 'uppercase',
                                    color: 'rgba(255,255,255,0.3)',
                                    marginBottom: 14,
                                }}
                            >
                                What happens next
                            </div>
                            <div
                                style={{
                                    fontFamily: "'DM Serif Display',serif",
                                    fontSize: 30,
                                    fontWeight: 400,
                                    color: WH,
                                    lineHeight: 1.2,
                                    marginBottom: 10,
                                }}
                            >
                                The full picture
                                <br />
                                <em style={{ color: GLD, fontStyle: 'italic' }}>lives in your blood.</em>
                            </div>
                            <div
                                style={{
                                    fontFamily: "'DM Serif Display',serif",
                                    fontStyle: 'italic',
                                    fontSize: 14,
                                    color: 'rgba(255,255,255,0.44)',
                                    marginBottom: 30,
                                    lineHeight: 1.55,
                                }}
                            >
                                This provisional report shows what your biology is likely signalling. Blood work confirms it with precision — and builds a plan on truth, not estimation.
                            </div>
                            {showCta ? (
                                <Link
                                    href="/funnel/blood-report"
                                    className="block w-full text-center no-underline"
                                    style={{
                                        background: GLD,
                                        color: FD,
                                        fontFamily: "'DM Sans',sans-serif",
                                        fontSize: 14,
                                        fontWeight: 800,
                                        letterSpacing: '0.05em',
                                        textTransform: 'uppercase',
                                        padding: '18px 24px',
                                        borderRadius: 100,
                                        cursor: 'pointer',
                                        border: 'none',
                                        outline: 'none',
                                        boxShadow: '0 6px 24px rgba(255,72,0,0.38)',
                                    }}
                                >
                                    Unlock the Complete Picture →
                                </Link>
                            ) : (
                                <button
                                    type="button"
                                    disabled
                                    style={{
                                        display: 'block',
                                        width: '100%',
                                        background: 'rgba(255,72,0,0.35)',
                                        color: FD,
                                        fontFamily: "'DM Sans',sans-serif",
                                        fontSize: 14,
                                        fontWeight: 800,
                                        letterSpacing: '0.05em',
                                        textTransform: 'uppercase',
                                        padding: '18px 24px',
                                        borderRadius: 100,
                                        cursor: 'not-allowed',
                                        border: 'none',
                                        outline: 'none',
                                        opacity: 0.85,
                                    }}
                                >
                                    User funnel CTA (disabled in admin)
                                </button>
                            )}
                            <div
                                style={{
                                    marginTop: 14,
                                    fontFamily: "'DM Sans',sans-serif",
                                    fontSize: 10.5,
                                    color: 'rgba(255,255,255,0.25)',
                                    lineHeight: 1.5,
                                }}
                            >
                                Thyrocare home collection · Results in 7–8 hours
                                <br />
                                Full personalized plan generated automatically
                            </div>
                            <div
                                style={{
                                    marginTop: 20,
                                    background: 'rgba(255,255,255,0.04)',
                                    border: '1px solid rgba(255,255,255,0.07)',
                                    borderRadius: 10,
                                    padding: '14px 16px',
                                    fontFamily: "'DM Sans',sans-serif",
                                    fontSize: 10.5,
                                    color: 'rgba(255,255,255,0.26)',
                                    lineHeight: 1.65,
                                    textAlign: 'left',
                                }}
                            >
                                <strong style={{ color: 'rgba(255,255,255,0.4)' }}>Important:</strong> This report is generated from your questionnaire responses only. It is not a clinical diagnosis, not a confirmed blood result, and not a treatment recommendation. Every signal shown is an estimate based on symptom patterns — not measured biological values. Do not start supplementation based on this report alone.
                            </div>
                        </div>
                    </div>
                    </ReportSlide>
                </div>

                <div
                    style={{
                        flexShrink: 0,
                        minHeight: showCta ? 84 : 70,
                        background: 'rgba(17,17,17,0.96)',
                        backdropFilter: 'blur(16px)',
                        WebkitBackdropFilter: 'blur(16px)',
                        borderTop: '1px solid rgba(255,255,255,0.06)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0 16px',
                        gap: 12,
                        paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
                    }}
                >
                    <button
                        type="button"
                        disabled={slideIndex === 0}
                        onClick={() => setSlideIndex(i => Math.max(i - 1, 0))}
                        style={{
                            fontFamily: "'DM Sans',sans-serif",
                            fontSize: 12,
                            fontWeight: 700,
                            letterSpacing: '0.06em',
                            padding: '11px 20px',
                            borderRadius: 100,
                            cursor: slideIndex === 0 ? 'default' : 'pointer',
                            border: '1px solid rgba(255,255,255,0.1)',
                            background: 'rgba(255,255,255,0.07)',
                            color: 'rgba(255,255,255,0.48)',
                            opacity: slideIndex === 0 ? 0.25 : 1,
                            minWidth: 80,
                            whiteSpace: 'nowrap',
                        }}
                    >
                        ← Back
                    </button>
                    <div
                        style={{
                            flex: 1,
                            minWidth: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                        }}
                    >
                        <span
                            style={{
                                textAlign: 'center',
                                fontFamily: "'DM Sans',sans-serif",
                                fontSize: 10.5,
                                fontWeight: 600,
                                color: 'rgba(255,255,255,0.28)',
                                letterSpacing: '0.04em',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                maxWidth: '100%',
                            }}
                        >
                            {navTitle}
                        </span>
                        {showCta ? (
                            <button
                                type="button"
                                onClick={() => router.push('/funnel/blood-report')}
                                style={{
                                    fontFamily: "'DM Sans',sans-serif",
                                    fontSize: 10.5,
                                    fontWeight: 700,
                                    letterSpacing: '0.05em',
                                    padding: '7px 14px',
                                    borderRadius: 100,
                                    cursor: 'pointer',
                                    border: `1px solid ${GLD}`,
                                    background: 'rgba(255,72,0,0.12)',
                                    color: GLD,
                                    whiteSpace: 'nowrap',
                                    maxWidth: '100%',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                }}
                            >
                                Go to blood report →
                            </button>
                        ) : null}
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            if (isLastSlide) {
                                if (showCta) router.push('/funnel/blood-report');
                            } else {
                                setSlideIndex(i => Math.min(i + 1, SLIDE_COUNT - 1));
                            }
                        }}
                        disabled={isLastSlide && !showCta}
                        style={{
                            fontFamily: "'DM Sans',sans-serif",
                            fontSize: 12,
                            fontWeight: isLastSlide ? 800 : 700,
                            letterSpacing: '0.06em',
                            padding: '11px 20px',
                            borderRadius: 100,
                            cursor: isLastSlide && !showCta ? 'not-allowed' : 'pointer',
                            border: 'none',
                            background: isLastSlide ? GLD : FL,
                            color: isLastSlide ? FD : WH,
                            minWidth: 80,
                            whiteSpace: 'nowrap',
                            boxShadow: isLastSlide ? '0 4px 16px rgba(255,72,0,0.25)' : 'none',
                        }}
                    >
                        {isLastSlide ? 'Unlock →' : 'Next →'}
                    </button>
                </div>
            </div>
        </>
    );
}

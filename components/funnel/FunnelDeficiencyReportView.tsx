'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { DeficiencyForUI } from '@/lib/assessment/preliminaryLlmPack';

const PRIMARY_ORANGE = '#FF4800';
const BLACK = '#111111';
const LIGHT_GREY = '#F4F4F4';
const DARK_GREEN = '#1B5E3F';
const WHITE = '#FFFFFF';

export type FunnelDeficiencyReportViewProps = {
    userName: string;
    deficiencies: DeficiencyForUI[];
    overallSummary?: string;
    bodyScore: number | null;
    domainScores: Record<string, number>;
    showCta?: boolean;
    previewBanner?: ReactNode;
};

function scoreWord(s: number) {
    if (s >= 75) return 'THRIVING';
    if (s >= 55) return 'DEVELOPING';
    if (s >= 40) return 'NEEDS ATTENTION';
    return 'BELOW BASELINE';
}

function scoreNote(s: number) {
    if (s >= 75) return 'Strong biological foundation';
    if (s >= 55) return 'Functional — not yet thriving';
    if (s >= 40) return 'Multiple systems under strain';
    return 'Significant deficiency signals';
}

function priorityStyle(severity: string): React.CSSProperties {
    if (severity === 'high') return { background: PRIMARY_ORANGE, color: WHITE };
    if (severity === 'moderate') return { background: '#D4AF37', color: WHITE };
    return { background: '#888888', color: WHITE };
}

function priorityLabel(severity: string): string {
    if (severity === 'high') return 'HIGH';
    if (severity === 'moderate') return 'MODERATE';
    return 'POSSIBLE';
}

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

    const score = bodyScore ?? 0;
    const domains = Object.entries(domainScores);
    const highCount = deficiencies.filter(d => d.severity === 'high').length;
    const conicDeg = score * 3.6;
    const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

    useEffect(() => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href =
            'https://fonts.googleapis.com/css2?family=DM+Serif+Display:ital,wght@0,400;0,700;1,400&family=DM+Sans:wght@400;500;600;700&family=DM+Mono:wght@400;500&display=swap';
        document.head.appendChild(link);
        return () => { document.head.removeChild(link); };
    }, []);

    useEffect(() => {
        const t = setTimeout(() => setBarsVisible(true), 400);
        return () => clearTimeout(t);
    }, []);

    return (
        <>
            <style>{`
                @media (max-width: 768px) {
                    .uv-header { flex-direction: column !important; padding: 32px 24px !important; }
                    .uv-header-right { margin-top: 16px !important; text-align: left !important; }
                    .uv-section { padding: 32px 24px !important; }
                    .uv-score-grid { grid-template-columns: 1fr !important; }
                    .uv-domain-grid { grid-template-columns: 1fr !important; }
                    .uv-2col { grid-template-columns: 1fr !important; }
                    .uv-3col { grid-template-columns: 1fr !important; }
                }
                .uv-def-card:hover {
                    border-color: ${PRIMARY_ORANGE} !important;
                    box-shadow: 0 4px 12px rgba(255,72,0,0.1);
                }
                .uv-sticky-cta-btn:hover {
                    opacity: 0.88;
                }
                .uv-cta-btn:hover {
                    background: #E63F00 !important;
                    transform: translateY(-2px);
                }
            `}</style>

            {previewBanner && <div>{previewBanner}</div>}

            <div style={{ background: WHITE, fontFamily: "'DM Sans', sans-serif", color: BLACK, lineHeight: 1.6, paddingBottom: showCta ? 72 : 0 }}>

                {/* ── HEADER ── */}
                <div
                    className="uv-header"
                    style={{ background: BLACK, color: WHITE, padding: '40px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}
                >
                    <div>
                        <h1 style={{ fontFamily: "'DM Serif Display', serif", fontSize: 24, fontWeight: 400, marginBottom: 8, letterSpacing: '0.02em' }}>
                            UVERAA
                        </h1>
                        <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>Your Personalized Deficiency Report</p>
                    </div>
                    <div className="uv-header-right" style={{ textAlign: 'right', fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>
                        <p><strong style={{ color: WHITE }}>{userName}</strong></p>
                        <p style={{ marginTop: 4 }}>Generated: {today}</p>
                        <p style={{ marginTop: 12, borderTop: '1px solid rgba(255,255,255,0.2)', paddingTop: 12 }}>
                            <span style={{ display: 'block', marginBottom: 4 }}>✓ QUESTIONNAIRE ONLY</span>
                            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>Blood work required for full plan</span>
                        </p>
                    </div>
                </div>

                {/* ── CONTAINER ── */}
                <div style={{ maxWidth: 800, margin: '0 auto' }}>

                    {/* ── SECTION 1: OVERVIEW ── */}
                    <div className="uv-section" style={{ padding: '48px 40px', borderBottom: '1px solid #EEE' }}>
                        <div style={{ display: 'inline-block', background: 'transparent', border: `1px solid ${PRIMARY_ORANGE}`, color: PRIMARY_ORANGE, padding: '6px 12px', borderRadius: 20, fontSize: 10, fontWeight: 600, marginBottom: 20 }}>
                            ✓ NOT A DIAGNOSIS · BLOOD WORK REQUIRED
                        </div>
                        <h2 style={{ fontFamily: "'DM Serif Display', serif", fontSize: 28, fontWeight: 400, color: BLACK, marginBottom: 8 }}>
                            The Full Picture Lives in Your Blood
                        </h2>
                        <p style={{ fontSize: 13, color: '#999', marginBottom: 28 }}>
                            This provisional report shows what your biology is likely signalling. Blood work confirms it with precision.
                        </p>

                        <div style={{ background: LIGHT_GREY, padding: 20, borderRadius: 6, marginBottom: 24, fontSize: 13, lineHeight: 1.7, color: '#666' }}>
                            {overallSummary ||
                                'Based on your questionnaire responses, this report identifies provisional deficiencies and estimates a supplement plan. Every signal here is an estimate based on symptom patterns — not measured biomarker values. Do not start supplementation based on this report alone.'}
                        </div>

                        <div
                            className="uv-3col"
                            style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginTop: 24 }}
                        >
                            {[
                                { value: deficiencies.length, label: 'Deficiency Signals' },
                                { value: highCount, label: 'High Priority' },
                                { value: score, label: 'Provisional Score' },
                            ].map(({ value, label }) => (
                                <div key={label} style={{ textAlign: 'center', padding: 16, background: LIGHT_GREY, borderRadius: 6 }}>
                                    <div style={{ fontFamily: "'DM Serif Display', serif", fontSize: 32, color: BLACK, marginBottom: 4 }}>{value}</div>
                                    <div style={{ fontSize: 12, color: '#999' }}>{label}</div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* ── SECTION 2: BODY SCORE ── */}
                    {bodyScore != null && (
                        <div className="uv-section" style={{ padding: '48px 40px', borderBottom: '1px solid #EEE' }}>
                            <h2 style={{ fontFamily: "'DM Serif Display', serif", fontSize: 28, fontWeight: 400, color: BLACK, marginBottom: 8 }}>
                                Your Provisional Body Score
                            </h2>
                            <p style={{ fontSize: 13, color: '#999', marginBottom: 28 }}>
                                A snapshot of your current biological profile based on your inputs.
                            </p>

                            <div
                                className="uv-score-grid"
                                style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 40, alignItems: 'center' }}
                            >
                                {/* Score circle */}
                                <div style={{ textAlign: 'center' }}>
                                    <div
                                        style={{
                                            width: 160, height: 160, margin: '0 auto 20px',
                                            borderRadius: '50%',
                                            background: `conic-gradient(${PRIMARY_ORANGE} 0deg ${conicDeg}deg, #F0F0F0 ${conicDeg}deg 360deg)`,
                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        }}
                                    >
                                        <div
                                            style={{
                                                width: 140, height: 140, background: WHITE,
                                                borderRadius: '50%', display: 'flex',
                                                alignItems: 'center', justifyContent: 'center',
                                                flexDirection: 'column',
                                            }}
                                        >
                                            <div style={{ fontFamily: "'DM Serif Display', serif", fontSize: 52, color: BLACK, lineHeight: 1 }}>{score}</div>
                                            <div style={{ fontSize: 11, color: '#999', marginTop: 2 }}>/100</div>
                                        </div>
                                    </div>
                                    <div style={{ fontWeight: 600, color: PRIMARY_ORANGE, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>
                                        {scoreWord(score)}
                                    </div>
                                    <div style={{ fontSize: 12, color: '#999' }}>{scoreNote(score)}</div>
                                </div>

                                {/* Domain bars */}
                                {domains.length > 0 && (
                                    <div>
                                        <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 16, color: BLACK }}>Health Domains</h3>
                                        <div
                                            className="uv-domain-grid"
                                            style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16 }}
                                        >
                                            {domains.map(([label, val]) => (
                                                <div key={label} style={{ padding: 12, background: LIGHT_GREY, borderRadius: 4 }}>
                                                    <div style={{ fontSize: 12, color: '#666', marginBottom: 6 }}>{label}</div>
                                                    <div style={{ width: '100%', height: 8, background: '#DDD', borderRadius: 4, overflow: 'hidden' }}>
                                                        <div
                                                            style={{
                                                                height: '100%', background: PRIMARY_ORANGE, borderRadius: 4,
                                                                width: barsVisible ? `${val}%` : '0%',
                                                                transition: 'width 1.1s cubic-bezier(0.4,0,0.2,1)',
                                                            }}
                                                        />
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div style={{ background: '#FFF5F0', borderLeft: `3px solid ${PRIMARY_ORANGE}`, padding: 16, borderRadius: 4, fontSize: 12, color: '#666', lineHeight: 1.6, marginTop: 28 }}>
                                <div style={{ fontWeight: 600, color: BLACK, textTransform: 'uppercase', fontSize: 10, letterSpacing: 1, marginBottom: 6 }}>About This Score</div>
                                ⚠ This is a provisional score based on your questionnaire responses alone. Blood work will give us Vitamin D, B12, CRP, lipids, thyroid — and a score built on biological truth, not estimation.
                            </div>
                        </div>
                    )}

                    {/* ── SECTION 3: DEFICIENCIES ── */}
                    {deficiencies.length > 0 && (
                        <div className="uv-section" style={{ padding: '48px 40px', borderBottom: '1px solid #EEE' }}>
                            <h2 style={{ fontFamily: "'DM Serif Display', serif", fontSize: 28, fontWeight: 400, color: BLACK, marginBottom: 8 }}>
                                What Your Profile Is Missing
                            </h2>
                            <p style={{ fontSize: 13, color: '#999', marginBottom: 28 }}>
                                Nutrient gaps most commonly associated with your symptom pattern. Likelihood reflects signal strength — not a confirmed result.
                            </p>

                            <div className="uv-2col" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 20 }}>
                                {deficiencies.map(def => (
                                    <div
                                        key={def.name}
                                        className="uv-def-card"
                                        style={{ border: '1px solid #EEE', padding: 20, borderRadius: 6, background: WHITE, transition: 'border-color 0.2s, box-shadow 0.2s' }}
                                    >
                                        <div style={{ fontWeight: 600, fontSize: 14, color: BLACK, marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                            <span>{def.name}</span>
                                            <span style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', padding: '4px 8px', borderRadius: 3, flexShrink: 0, ...priorityStyle(def.severity) }}>
                                                {priorityLabel(def.severity)}
                                            </span>
                                        </div>
                                        <p style={{ fontSize: 12, color: '#999', lineHeight: 1.6, marginBottom: 10 }}>
                                            {def.explanation || def.description}
                                        </p>
                                        <p style={{ fontSize: 11, color: '#999' }}>🩸 Blood confirms exact levels and corrective dose</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* ── SECTION 4: SUPPLEMENT PREVIEW ── */}
                    {deficiencies.length > 0 && (
                        <div className="uv-section" style={{ padding: '48px 40px', borderBottom: '1px solid #EEE' }}>
                            <h2 style={{ fontFamily: "'DM Serif Display', serif", fontSize: 28, fontWeight: 400, color: BLACK, marginBottom: 8 }}>
                                Your Provisional Supplement Preview
                            </h2>
                            <p style={{ fontSize: 13, color: '#999', marginBottom: 28 }}>
                                Provisionally indicated supplements based on your profile. Dosage is locked — getting it wrong without blood data is worse than not supplementing at all.
                            </p>

                            <div className="uv-2col" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 20 }}>
                                {deficiencies.map(def => (
                                    <div key={def.name} style={{ border: '1px solid #EEE', padding: 20, borderRadius: 6, background: WHITE }}>
                                        <div style={{ fontWeight: 600, fontSize: 14, color: BLACK, marginBottom: 8 }}>{def.name}</div>
                                        <div style={{ fontSize: 12, color: '#999', marginBottom: 8 }}>Supports daily nutrient balance</div>
                                        <div style={{ fontSize: 11, color: PRIMARY_ORANGE, fontWeight: 500 }}>{def.description}</div>
                                        <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid #EEE', fontSize: 11, color: '#999' }}>
                                            🩸 Dosage locked until blood work
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* ── SECTION 5: WHAT BLOOD WORK CHANGES ── */}
                    <div className="uv-section" style={{ padding: '48px 40px', borderBottom: '1px solid #EEE' }}>
                        <h2 style={{ fontFamily: "'DM Serif Display', serif", fontSize: 28, fontWeight: 400, color: BLACK, marginBottom: 8 }}>
                            What Blood Work Changes
                        </h2>
                        <p style={{ fontSize: 13, color: '#999', marginBottom: 28 }}>
                            This questionnaire gives direction. Blood work gives precision. Here&apos;s exactly what unlocks.
                        </p>

                        <div className="uv-2col" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 20 }}>
                            {[
                                { icon: '📊', title: 'Exact Deficiency Depth', desc: 'Instead of "likely low" — we know the exact ng/mL or pg/mL. That number determines 2,000 IU vs 5,000 IU.' },
                                { icon: '💊', title: 'Precise Dosage for Every Supplement', desc: 'Blood markers tell us exactly how depleted your reserves are — and whether you need corrective or maintenance dosing.' },
                                { icon: '🛡️', title: 'Safety Mode Activation', desc: 'Blood work may reveal liver, kidney, thyroid signals requiring protocol changes — protecting you from harmful combinations.' },
                                { icon: '💰', title: 'Accurate Plan Pricing', desc: 'Final kit price depends on supplements confirmed vs. removed. Blood work may change the cost significantly.' },
                                { icon: '📈', title: 'Your True Body Score', desc: `The ${score}/100 is our best estimate. Blood gives us a score built on Vitamin D, B12, CRP, lipids, thyroid — biological truth.` },
                                { icon: '🔄', title: 'Adaptive Plan Management', desc: 'Blood work baseline enables quarterly updates. As deficiencies improve, we adjust your stack — reducing cost and avoiding over-supplementation.' },
                            ].map(({ icon, title, desc }) => (
                                <div key={title} style={{ padding: 16, background: LIGHT_GREY, borderRadius: 6 }}>
                                    <div style={{ fontSize: 24, marginBottom: 8 }}>{icon}</div>
                                    <div style={{ fontWeight: 600, fontSize: 13, color: BLACK, marginBottom: 6 }}>{title}</div>
                                    <div style={{ fontSize: 12, color: '#999', lineHeight: 1.6 }}>{desc}</div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* ── SECTION 6: PRICING ── */}
                    <div className="uv-section" style={{ padding: '48px 40px', borderBottom: '1px solid #EEE' }}>
                        <h2 style={{ fontFamily: "'DM Serif Display', serif", fontSize: 28, fontWeight: 400, color: BLACK, marginBottom: 8 }}>
                            Estimated Plan Range
                        </h2>
                        <p style={{ fontSize: 13, color: '#999', marginBottom: 28 }}>
                            Based on your provisional supplement count. Final price confirmed in your full personalized report.
                        </p>

                        <div style={{ background: DARK_GREEN, color: WHITE, padding: 32, borderRadius: 8, textAlign: 'center', marginBottom: 32 }}>
                            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 1, color: 'rgba(255,255,255,0.7)', marginBottom: 12 }}>
                                ESTIMATED MONTHLY INVESTMENT
                            </div>
                            <div style={{ fontFamily: "'DM Serif Display', serif", fontSize: 42, color: WHITE, marginBottom: 12 }}>
                                ₹1,800 – ₹3,800
                            </div>
                            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)' }}>
                                per month · range based on supplements confirmed by blood work
                            </div>
                            <div
                                className="uv-3col"
                                style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginTop: 24 }}
                            >
                                {[
                                    { label: 'LOWER END', value: '₹1,800', note: '4–5 confirmed' },
                                    { label: 'MOST COMMON', value: '₹2,200–₹3,000', note: '5–6 confirmed' },
                                    { label: 'UPPER END', value: '₹3,800', note: '7–8 confirmed' },
                                ].map(({ label, value, note }) => (
                                    <div key={label} style={{ background: 'rgba(255,255,255,0.05)', padding: 12, borderRadius: 4, textAlign: 'center', fontSize: 11 }}>
                                        <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: 9, textTransform: 'uppercase', marginBottom: 4 }}>{label}</div>
                                        <div style={{ color: WHITE, fontWeight: 600 }}>{value}</div>
                                        <div style={{ fontSize: 10, marginTop: 4, color: 'rgba(255,255,255,0.6)' }}>{note}</div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div style={{ background: '#FFF5F0', borderLeft: `3px solid ${PRIMARY_ORANGE}`, padding: 16, borderRadius: 4, fontSize: 12, color: '#666', lineHeight: 1.6 }}>
                            <div style={{ fontWeight: 600, color: BLACK, textTransform: 'uppercase', fontSize: 10, letterSpacing: 1, marginBottom: 6 }}>How Pricing Works</div>
                            <strong>Step 1:</strong> Blood work confirms supplement count<br />
                            <strong>Step 2:</strong> Exact price shown in full report<br />
                            <strong>Step 3:</strong> You decide before payment
                        </div>
                    </div>

                    {/* ── SECTION 7: NEXT STEPS ── */}
                    <div className="uv-section" style={{ padding: '48px 40px' }}>
                        <h2 style={{ fontFamily: "'DM Serif Display', serif", fontSize: 28, fontWeight: 400, color: BLACK, marginBottom: 8 }}>
                            What Happens Next
                        </h2>
                        <p style={{ fontSize: 13, color: '#999', marginBottom: 28 }}>
                            Your path to a blood-verified supplement plan.
                        </p>

                        <div className="uv-3col" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 20 }}>
                            {[
                                { num: '01', title: 'Upload Blood Work', desc: 'Thyrocare home collection · Results in 7–8 hours' },
                                { num: '02', title: 'Get Full Plan', desc: 'Personalized, blood-verified supplement stack' },
                                { num: '03', title: 'Start Your Kit', desc: '30-day sachets delivered monthly with support' },
                            ].map(({ num, title, desc }) => (
                                <div key={num} style={{ textAlign: 'center', padding: 24, background: LIGHT_GREY, borderRadius: 6 }}>
                                    <div style={{ fontFamily: "'DM Serif Display', serif", fontSize: 24, color: PRIMARY_ORANGE, marginBottom: 8 }}>{num}</div>
                                    <div style={{ fontWeight: 600, fontSize: 13, color: BLACK, marginBottom: 6 }}>{title}</div>
                                    <div style={{ fontSize: 12, color: '#999' }}>{desc}</div>
                                </div>
                            ))}
                        </div>
                    </div>

                </div>

                {/* ── FOOTER ── */}
                <div style={{ background: BLACK, color: WHITE, padding: 40, textAlign: 'center', fontSize: 12 }}>
                    <p style={{ color: 'rgba(255,255,255,0.7)', marginBottom: 16, lineHeight: 1.6 }}>
                        Your next step: Upload your blood work report to unlock your complete, personalized supplement plan.
                    </p>
                    {showCta ? (
                        <button
                            type="button"
                            className="uv-cta-btn"
                            onClick={() => router.push('/funnel/blood-report')}
                            style={{
                                display: 'inline-block', background: PRIMARY_ORANGE, color: BLACK,
                                padding: '14px 40px', borderRadius: 6, fontWeight: 600,
                                textTransform: 'uppercase', letterSpacing: 1, fontSize: 12,
                                marginTop: 16, border: 'none', cursor: 'pointer',
                                transition: 'all 0.3s ease',
                            }}
                        >
                            UNLOCK COMPLETE PLAN →
                        </button>
                    ) : (
                        <button
                            type="button"
                            disabled
                            style={{
                                display: 'inline-block', background: 'rgba(255,72,0,0.35)', color: BLACK,
                                padding: '14px 40px', borderRadius: 6, fontWeight: 600,
                                textTransform: 'uppercase', letterSpacing: 1, fontSize: 12,
                                marginTop: 16, border: 'none', cursor: 'not-allowed', opacity: 0.85,
                            }}
                        >
                            USER FUNNEL CTA (DISABLED IN ADMIN)
                        </button>
                    )}
                    <div style={{ background: 'rgba(255,255,255,0.05)', borderLeft: `3px solid ${PRIMARY_ORANGE}`, padding: 16, borderRadius: 4, fontSize: 10, color: 'rgba(255,255,255,0.7)', lineHeight: 1.6, marginTop: 24, textAlign: 'left' }}>
                        <strong>Important:</strong> This report is generated from your questionnaire responses only. It is not a clinical diagnosis, not a confirmed blood result, and not a treatment recommendation. Every signal shown is an estimate based on symptom patterns — not measured biological values. Do not start supplementation based on this report alone. The full picture lives in your blood.
                    </div>
                </div>

            </div>

            {/* ── STICKY CTA BAR ── */}
            {showCta && (
                <div style={{
                    position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 1000,
                    background: BLACK, borderTop: `2px solid ${PRIMARY_ORANGE}`,
                    padding: '12px 24px', display: 'flex', alignItems: 'center',
                    justifyContent: 'center', gap: 16,
                }}>
                    <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: 500 }}>
                        The Full Picture Lives in Your Blood
                    </span>
                    <button
                        type="button"
                        className="uv-sticky-cta-btn"
                        onClick={() => router.push('/funnel/blood-report')}
                        style={{
                            background: PRIMARY_ORANGE, color: BLACK,
                            padding: '12px 32px', borderRadius: 6, fontWeight: 700,
                            textTransform: 'uppercase', letterSpacing: 1, fontSize: 12,
                            border: 'none', cursor: 'pointer', whiteSpace: 'nowrap',
                            transition: 'opacity 0.2s ease',
                        }}
                    >
                        UNLOCK COMPLETE PLAN →
                    </button>
                </div>
            )}
        </>
    );
}

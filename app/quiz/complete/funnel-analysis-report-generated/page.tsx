'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { usePackageFlowRedirect } from '@/lib/hooks/usePackageFlowRedirect';
import Header from '@/components/Header';
import DeficiencyInsightsPageLoading from '@/components/report/DeficiencyInsightsPageLoading';
import FunnelDeficiencyReportView from '@/components/funnel/FunnelDeficiencyReportView';
import ReportUnlockOtp from '@/components/quiz/ReportUnlockOtp';
import { domainScoresFromBodyScoresJson } from '@/lib/funnel/domainScoresFromBodyScores';
import {
    normalizeDeficienciesInput,
    resolvePreliminaryDeficiencyUi,
    type DeficiencyForUI,
} from '@/lib/assessment/preliminaryLlmPack';

async function fetchShortExplanations(normalized: DeficiencyForUI[]): Promise<{
    deficiencies: DeficiencyForUI[];
    overallSummary?: string;
}> {
    const resp = await fetch('/api/assessment/explain', { method: 'POST' });
    if (!resp.ok) return { deficiencies: normalized };
    const data = await resp.json();
    const overallSummary = typeof data.overallSummary === 'string' ? data.overallSummary : undefined;
    if (!Array.isArray(data.deficiencyExplanations)) return { deficiencies: normalized, overallSummary };
    const explanationMap = new Map<string, string>();
    for (const item of data.deficiencyExplanations) {
        if (item.name && item.explanation) explanationMap.set(item.name, item.explanation);
    }
    const deficiencies = normalized.map(d => ({
        ...d,
        explanation: explanationMap.get(d.name) || d.explanation,
    }));
    return { deficiencies, overallSummary };
}

async function fetchDetailedPack(): Promise<{ overall?: string; byName: Record<string, string> }> {
    const resp = await fetch('/api/assessment/explain-detailed', { method: 'POST' });
    if (!resp.ok) return { overall: '', byName: {} };
    const data = await resp.json();
    const byName: Record<string, string> = {};
    for (const x of data.deficiencyDetailedExplanations || []) {
        if (x.name && x.detailedExplanation) byName[x.name] = x.detailedExplanation;
    }
    return { overall: data.overallSummaryDetailed, byName };
}

export default function FunnelAnalysisReportPage() {
    const router = useRouter();
    const { user, loading: authLoading } = useAuth();
    usePackageFlowRedirect();

    const [loading, setLoading] = useState(true);
    const [notReady, setNotReady] = useState(false);
    const [deficiencies, setDeficiencies] = useState<DeficiencyForUI[]>([]);
    const [overallSummary, setOverallSummary] = useState<string | undefined>();
    const [bodyScore, setBodyScore] = useState<number | null>(null);
    const [domainScores, setDomainScores] = useState<Record<string, number>>({});
    const [userName, setUserName] = useState('');
    const [unlocked, setUnlocked] = useState(false);

    const needsUnlock = Boolean(user) && !user?.phoneVerified && !unlocked;

    const fetchReport = async () => {
        try {
            const resp = await fetch('/api/report/latest');
            if (!resp.ok) {
                setLoading(false);
                setNotReady(true);
                return;
            }
            const data = await resp.json();

            setBodyScore(data.scores?.overallScore ?? null);
            setUserName(data.userName || user?.name || '');
            setDomainScores(domainScoresFromBodyScoresJson(data.scores ?? {}));

            const normalized = normalizeDeficienciesInput(data.deficiencies);
            const { deficiencies: defs, overallSummary: summary } =
                await resolvePreliminaryDeficiencyUi(
                    normalized,
                    data.preliminaryLlmPack,
                    fetchShortExplanations,
                    fetchDetailedPack,
                );

            setDeficiencies(defs);
            if (summary) setOverallSummary(summary);
            setLoading(false);
        } catch (e) {
            console.error(e);
            setLoading(false);
            setNotReady(true);
        }
    };

    useEffect(() => {
        if (authLoading) return;

        if (!user) {
            router.replace('/');
            return;
        }

        if (!user.phoneVerified && !unlocked) {
            setLoading(false);
            return;
        }

        void fetchReport();
        const interval = setInterval(fetchReport, 30000);
        return () => clearInterval(interval);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user, authLoading, router, unlocked]);

    if (authLoading) return <DeficiencyInsightsPageLoading />;

    if (!user) return <DeficiencyInsightsPageLoading />;

    if (needsUnlock) {
        return (
            <ReportUnlockOtp
                initialPhoneNumber={user.phoneNumber}
                userName={user.name || undefined}
                onUnlocked={() => {
                    setUnlocked(true);
                    setLoading(true);
                    setNotReady(false);
                }}
            />
        );
    }

    if (loading) return <DeficiencyInsightsPageLoading />;

    if (notReady) {
        return (
            <div className="min-h-screen" style={{ background: '#faf8f4' }}>
                <Header currentPage="dashboard" showLogin={false} />
                <div className="container mx-auto px-4 sm:px-6 py-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
                    <div className="w-full max-w-2xl mx-auto py-8 md:py-10 text-center">
                        <h2 className="text-2xl font-bold text-forest">Report not ready</h2>
                        <p className="mt-4 text-ink-mid">Your report isn't available yet. We'll keep checking — or you can retry manually.</p>
                        <div className="mt-6 flex items-center justify-center gap-3">
                            <button
                                onClick={() => {
                                    setLoading(true);
                                    setNotReady(false);
                                    void fetchReport();
                                }}
                                className="px-6 py-2 bg-forest text-white rounded-xl font-semibold"
                            >
                                Retry
                            </button>
                            <button
                                onClick={() => router.replace('/funnel/blood-report')}
                                className="px-6 py-2 border rounded-xl font-semibold"
                            >
                                Back
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <FunnelDeficiencyReportView
            userName={userName}
            deficiencies={deficiencies}
            overallSummary={overallSummary}
            bodyScore={bodyScore}
            domainScores={domainScores}
            showCta
            interactiveCarousel
        />
    );
}

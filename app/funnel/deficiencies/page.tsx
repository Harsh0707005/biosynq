'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import DeficiencyInsightsPageLoading from '@/components/report/DeficiencyInsightsPageLoading';
import FunnelDeficiencyReportView from '@/components/funnel/FunnelDeficiencyReportView';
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

export default function FunnelDeficienciesPage() {
    const router = useRouter();
    const { user, loading: authLoading } = useAuth();

    const [loading, setLoading] = useState(true);
    const [deficiencies, setDeficiencies] = useState<DeficiencyForUI[]>([]);
    const [overallSummary, setOverallSummary] = useState<string | undefined>();
    const [bodyScore, setBodyScore] = useState<number | null>(null);
    const [domainScores, setDomainScores] = useState<Record<string, number>>({});
    const [userName, setUserName] = useState('');

    useEffect(() => {
        if (authLoading) return;

        if (!user) {
            router.replace('/');
            return;
        }

        const run = async () => {
            try {
                const resp = await fetch('/api/report/latest');
                if (!resp.ok) {
                    setLoading(false);
                    router.replace('/funnel/48h');
                    return;
                }
                const data = await resp.json();

                setBodyScore(data.scores?.overallScore ?? null);
                setUserName(data.userName || user.name || '');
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
                router.replace('/funnel/48h');
            }
        };
        void run();
    }, [user, authLoading, router]);

    if (authLoading) return <DeficiencyInsightsPageLoading />;

    if (loading) return <DeficiencyInsightsPageLoading />;

    return (
        <FunnelDeficiencyReportView
            userName={userName}
            deficiencies={deficiencies}
            overallSummary={overallSummary}
            bodyScore={bodyScore}
            domainScores={domainScores}
            showCta
        />
    );
}

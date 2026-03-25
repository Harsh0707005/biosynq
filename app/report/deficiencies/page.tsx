'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import DeficiencyPatterns from '@/components/report/DeficiencyPatterns';
import DeficiencyInsightsPageLoading from '@/components/report/DeficiencyInsightsPageLoading';
import Header from '@/components/Header';

type DeficiencyForUI = {
    name: string;
    severity: 'low' | 'moderate' | 'high';
    description: string;
    explanation?: string;
};

function normalizeDeficiencies(input: unknown): DeficiencyForUI[] {
    if (!Array.isArray(input)) return [];

    if (input.every((x) => typeof x === 'string')) {
        return (input as string[])
            .map((name) => name?.trim())
            .filter(Boolean)
            .map((name) => ({
                name,
                severity: 'moderate' as const,
                description: 'Based on your questionnaire patterns, this is a likely deficiency signal.',
            }));
    }

    return (input as any[])
        .map((d) => {
            const name = typeof d?.name === 'string' ? d.name.trim() : '';
            if (!name) return null;
            const severityRaw =
                d?.severity === 'high' || d?.severity === 'moderate' || d?.severity === 'low'
                    ? d.severity
                    : 'moderate';
            const description =
                typeof d?.description === 'string' && d.description.trim()
                    ? d.description.trim()
                    : 'Based on your questionnaire patterns, this is a likely deficiency signal.';
            return { name, severity: severityRaw, description };
        })
        .filter(Boolean) as DeficiencyForUI[];
}

async function fetchShortExplanations(normalized: DeficiencyForUI[]): Promise<{
    deficiencies: DeficiencyForUI[];
    overallSummary?: string;
}> {
    const resp = await fetch('/api/assessment/explain', { method: 'POST' });
    if (!resp.ok) return { deficiencies: normalized };
    const data = await resp.json();
    const overallSummary = typeof data.overallSummary === 'string' ? data.overallSummary : undefined;
    if (!Array.isArray(data.deficiencyExplanations)) {
        return { deficiencies: normalized, overallSummary };
    }
    const explanationMap = new Map<string, string>();
    for (const item of data.deficiencyExplanations) {
        if (item.name && item.explanation) {
            explanationMap.set(item.name, item.explanation);
        }
    }
    const deficiencies = normalized.map((d) => ({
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
        if (x.name && x.detailedExplanation) {
            byName[x.name] = x.detailedExplanation;
        }
    }
    return {
        overall: data.overallSummaryDetailed,
        byName,
    };
}

function getScoreColor(score: number) {
    if (score >= 80) return 'text-green-400';
    if (score >= 60) return 'text-yellow-400';
    return 'text-red-400';
}

function getScoreLabel(score: number) {
    if (score >= 80) return 'Excellent';
    if (score >= 60) return 'Good';
    if (score >= 40) return 'Needs Attention';
    return 'Needs Improvement';
}

export default function ReportDeficienciesPage() {
    const router = useRouter();
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [deficiencies, setDeficiencies] = useState<DeficiencyForUI[]>([]);
    const [overallSummary, setOverallSummary] = useState<string | undefined>();
    const [bodyScore, setBodyScore] = useState<number | null>(null);
    const [userName, setUserName] = useState<string>('');
    const [detailPack, setDetailPack] = useState<{
        overall?: string;
        byName: Record<string, string>;
    } | null>(null);

    useEffect(() => {
        if (!user) {
            router.push('/');
            return;
        }

        const fetchReport = async () => {
            try {
                const response = await fetch('/api/report/latest');
                if (!response.ok) {
                    setLoading(false);
                    router.push('/dashboard');
                    return;
                }
                const data = await response.json();
                const normalized = normalizeDeficiencies(data.deficiencies);
                setBodyScore(data.scores?.overallScore ?? null);
                setUserName(data.userName || user.name || '');

                const detailedPromise =
                    normalized.length > 0
                        ? fetchDetailedPack().catch((e) => {
                              console.error(e);
                              return { overall: '', byName: {} };
                          })
                        : Promise.resolve({ overall: '', byName: {} });

                const [short, pack] = await Promise.all([
                    fetchShortExplanations(normalized),
                    detailedPromise,
                ]);

                setDeficiencies(short.deficiencies);
                if (short.overallSummary) {
                    setOverallSummary(short.overallSummary);
                }
                setDetailPack({ overall: pack.overall, byName: pack.byName });

                setLoading(false);
            } catch (error) {
                console.error('Error fetching report:', error);
                router.push('/dashboard');
            }
        };

        fetchReport();
    }, [user]);

    if (loading) {
        return <DeficiencyInsightsPageLoading />;
    }

    return (
        <div className="min-h-screen bg-linear-to-br from-teal-50 via-white to-cyan-50 pt-20 pb-12 md:pb-20">
            <Header currentPage="dashboard" />
            <div className="container mx-auto px-4 sm:px-6 py-6 md:py-8 max-w-4xl">

                {/* Body Score Hero */}
                {bodyScore !== null && (
                    <div className="mb-8 rounded-2xl md:rounded-3xl bg-linear-to-br from-slate-800 to-slate-900 shadow-2xl overflow-hidden">
                        <div className="relative px-6 py-8 md:px-10 md:py-12 text-center text-white">
                            <div className="absolute top-0 right-0 w-40 h-40 bg-teal-500 opacity-10 rounded-full blur-3xl -mt-12 -mr-12" />
                            <div className="absolute bottom-0 left-0 w-40 h-40 bg-cyan-500 opacity-10 rounded-full blur-3xl -mb-12 -ml-12" />

                            {userName && (
                                <p className="text-sm md:text-base text-slate-400 mb-1">
                                    {userName}&apos;s Assessment
                                </p>
                            )}
                            <h2 className="text-lg md:text-xl font-medium text-slate-300 mb-4">
                                Your Body Score
                            </h2>

                            <div className={`text-7xl md:text-8xl font-extrabold tracking-tighter ${getScoreColor(bodyScore)}`}>
                                {bodyScore}
                                <span className="text-2xl md:text-3xl text-slate-500 font-normal ml-1">/100</span>
                            </div>

                            <div className="mt-4 inline-block px-5 py-1.5 rounded-full bg-white/10 backdrop-blur-sm text-sm md:text-base font-medium">
                                {getScoreLabel(bodyScore)}
                            </div>

                            <p className="mt-4 text-xs md:text-sm text-slate-400 max-w-md mx-auto">
                                Preliminary estimate based on your lifestyle and health inputs. Subject to change after blood work and doctor review.
                            </p>
                        </div>
                    </div>
                )}

                {/* Deficiency Patterns */}
                <DeficiencyPatterns
                    deficiencies={deficiencies}
                    overallSummary={overallSummary}
                    overallSummaryDetailed={detailPack?.overall}
                    detailedByName={detailPack?.byName ?? {}}
                />

                <div className="mt-6 md:mt-8 flex flex-col gap-3 md:gap-4">
                    <a
                        href="/api/report/download"
                        target="_blank"
                        className="w-full py-2.5 md:py-3 bg-white border-2 border-teal-500 text-teal-600 rounded-full font-bold text-base md:text-lg text-center shadow-sm hover:bg-teal-50 transition-all"
                    >
                        Download PDF Report
                    </a>
                </div>
            </div>
        </div>
    );
}

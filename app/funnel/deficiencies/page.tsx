'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import Header from '@/components/Header';
import DeficiencyPatterns from '@/components/report/DeficiencyPatterns';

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
        description:
          'Based on your questionnaire patterns, this is a likely deficiency signal.',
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

export default function FunnelDeficienciesPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [deficiencies, setDeficiencies] = useState<DeficiencyForUI[]>([]);
  const [overallSummary, setOverallSummary] = useState<string | undefined>();
  const [bodyScore, setBodyScore] = useState<number | null>(null);
  const [userName, setUserName] = useState<string>('');

  useEffect(() => {
    if (!user) {
      router.push('/');
      return;
    }

    const run = async () => {
      try {
        const resp = await fetch('/api/report/latest');
        if (!resp.ok) {
          router.push('/funnel/48h');
          return;
        }
        const data = await resp.json();
        const normalized = normalizeDeficiencies(data.deficiencies);
        setDeficiencies(normalized);
        setBodyScore(data.scores?.overallScore ?? null);
        setUserName(data.userName || user.name || '');
        setLoading(false);

        fetchExplanations();
      } catch (e) {
        console.error(e);
        router.push('/funnel/48h');
      }
    };

    run();
  }, [user]);

  const fetchExplanations = async () => {
    try {
      const resp = await fetch('/api/assessment/explain', { method: 'POST' });
      if (!resp.ok) return;
      const data = await resp.json();

      if (data.overallSummary) {
        setOverallSummary(data.overallSummary);
      }

      if (Array.isArray(data.deficiencyExplanations)) {
        const explanationMap = new Map<string, string>();
        for (const item of data.deficiencyExplanations) {
          if (item.name && item.explanation) {
            explanationMap.set(item.name, item.explanation);
          }
        }

        setDeficiencies((prev) =>
          prev.map((d) => ({
            ...d,
            explanation: explanationMap.get(d.name) || d.explanation,
          })),
        );
      }
    } catch (e) {
      console.error('Failed to fetch explanations:', e);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-linear-to-br from-teal-50 via-white to-cyan-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-linear-to-br from-teal-50 via-white to-cyan-50">
      <Header currentPage="dashboard" showLogin={false} />
      <div className="container mx-auto px-4 sm:px-6 py-10 max-w-[920px]">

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
        <div className="bg-white rounded-2xl md:rounded-3xl shadow-xl p-6 md:p-10">
          <DeficiencyPatterns
            deficiencies={deficiencies}
            overallSummary={overallSummary}
            compact
          />

          <div className="mt-8 flex justify-center">
            <button
              onClick={() => router.push('/funnel/blood-report')}
              className="px-10 py-3 bg-linear-to-r from-teal-500 to-cyan-500 text-white rounded-xl font-bold shadow-lg hover:shadow-xl transition"
            >
              Continue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

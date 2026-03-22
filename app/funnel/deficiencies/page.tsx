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
};

function normalizeDeficiencies(input: unknown): DeficiencyForUI[] {
  if (!Array.isArray(input)) return [];

  // LLM assessment pipeline often stores deficiencies as string[]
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

  // Legacy / report UI expects objects with severity + description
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

export default function FunnelDeficienciesPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [reportData, setReportData] = useState<any>(null);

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
        setReportData(data);
      } catch (e) {
        console.error(e);
        router.push('/funnel/48h');
      } finally {
        setLoading(false);
      }
    };

    run();
  }, [user]);

  if (loading || !reportData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-teal-50 via-white to-cyan-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50">
      <Header currentPage="dashboard" showLogin={false} />
      <div className="container mx-auto px-4 sm:px-6 py-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
        <div className="bg-white rounded-2xl md:rounded-3xl shadow-xl p-6 md:p-10 w-full max-w-[920px]">
          <DeficiencyPatterns deficiencies={normalizeDeficiencies(reportData.deficiencies)} compact />

          {/* V2: Body score temporarily hidden */}
          {/*
          <div className="mt-6 text-center">
            <button
              onClick={() => router.push('/report/scores')}
              className="px-8 py-3 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold"
            >
              View body score
            </button>
          </div>
          */}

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


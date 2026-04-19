'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import { useAuth } from '@/contexts/AuthContext';
import { Clock, CheckCircle, Stethoscope } from 'lucide-react';

type Status = 'waiting' | 'ready';

export default function Funnel48hPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [status, setStatus] = useState<Status>('waiting');

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.push('/');
      return;
    }

    checkStatus();
    const interval = setInterval(checkStatus, 30000);
    return () => clearInterval(interval);
  }, [user, authLoading, router]);

  const checkStatus = async () => {
    try {
      const resp = await fetch('/api/ipd/status');
      if (!resp.ok) return;
      const data = await resp.json();

      if (data.state === 'ACTIVE_CYCLE' || data.userReportReady) {
        setStatus('ready');
      }
    } catch {
      // Silent fail on poll
    }
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-screen bg-linear-to-br from-teal-50 via-white to-cyan-50">
        <Header currentPage="dashboard" showLogin={false} />
        <div className="container mx-auto px-4 sm:px-6 py-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
          <div className="h-12 w-12 rounded-full border-2 border-teal-500 border-t-transparent animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-linear-to-br from-teal-50 via-white to-cyan-50">
      <Header currentPage="dashboard" showLogin={false} />
      <div className="container mx-auto px-4 sm:px-6 py-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
        <div className="bg-white rounded-2xl md:rounded-3xl shadow-xl p-6 md:p-10 w-full max-w-[920px]">

          {status === 'waiting' ? (
            <div className="text-center">
              {/* Icon */}
              <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-teal-50 mb-5">
                <Stethoscope size={38} className="text-teal-600" />
              </div>

              <h1 className="text-2xl md:text-3xl font-bold text-slate-900">
                Thanks for submitting!
              </h1>

              <p className="text-slate-600 mt-4 max-w-lg mx-auto text-base md:text-lg">
                Our doctor is analyzing your report and preparing your personalized plan.
              </p>

              {/* 12 hours badge */}
              <div className="mt-6 inline-flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-full px-5 py-2.5">
                <Clock size={18} className="text-slate-500" />
                <span className="font-semibold text-slate-700">
                  We&apos;ll get back to you within 12 hours
                </span>
              </div>

              {/* What happens next */}
              <div className="mt-8 max-w-md mx-auto text-left">
                <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wide mb-3">
                  What happens next
                </h3>
                <div className="space-y-3">
                  {[
                    'Doctor reviews your blood work & health data',
                    'Your personalized supplement plan is prepared',
                    'You get notified via WhatsApp when ready',
                  ].map((text, i) => (
                    <div key={i} className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-teal-100 flex items-center justify-center shrink-0 mt-0.5">
                        <span className="text-xs font-bold text-teal-700">{i + 1}</span>
                      </div>
                      <p className="text-sm text-slate-700">{text}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => router.push('/funnel/deficiencies')}
                  className="w-full sm:w-auto px-8 py-3 rounded-xl font-bold border-2 border-teal-500 text-teal-700 bg-white hover:bg-teal-50 transition shadow-sm"
                >
                  View body score &amp; deficiency report
                </button>
              </div>

              <p className="mt-6 text-xs text-slate-400">
                You can close this page — we&apos;ll notify you when your report is ready.
              </p>
            </div>
          ) : (
            <div className="text-center">
              {/* Ready state */}
              <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-green-50 mb-5">
                <CheckCircle size={40} className="text-green-600" />
              </div>

              <h1 className="text-2xl md:text-3xl font-bold text-slate-900">
                Your Report is Ready!
              </h1>

              <p className="text-slate-600 mt-3 max-w-md mx-auto">
                Your personalized health report and supplement plan are ready to view.
              </p>

              <div className="mt-6 flex justify-center">
                <button
                  onClick={() => router.push('/funnel/deficiencies')}
                  className="px-10 py-3 bg-linear-to-r from-teal-500 to-cyan-500 text-white rounded-xl font-bold shadow-lg hover:shadow-xl transition"
                >
                  View Your Report
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

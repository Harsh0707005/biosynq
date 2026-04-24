'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import { useAuth } from '@/contexts/AuthContext';
import { Clock, CheckCircle, Stethoscope } from 'lucide-react';

type Status = 'waiting' | 'ready';
const RULE = '#e4e0d8';
const PAPER = '#faf8f4';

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
      <div className="min-h-screen" style={{ background: PAPER }}>
        <Header currentPage="dashboard" showLogin={false} />
        <div className="container mx-auto px-4 sm:px-6 py-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
          <div className="h-12 w-12 rounded-full border-2 border-forest border-t-transparent animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ background: PAPER }}>
      <Header currentPage="dashboard" showLogin={false} />
      <div className="container mx-auto px-4 sm:px-6 py-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
        <div className="bg-white rounded-2xl md:rounded-3xl shadow-sm p-6 md:p-10 w-full max-w-[920px] border" style={{ borderColor: RULE }}>

          {status === 'waiting' ? (
            <div className="text-center">
              {/* Icon */}
              <div className="inline-flex items-center justify-center w-20 h-20 rounded-full mb-5" style={{ background: '#edf7f2' }}>
                <Stethoscope size={38} className="text-forest" />
              </div>

              <h1 className="text-2xl md:text-3xl font-bold text-forest">
                Thanks for submitting!
              </h1>

              <p className="text-ink-mid mt-4 max-w-lg mx-auto text-base md:text-lg">
                Our doctor is analyzing your report and preparing your personalized plan.
              </p>

              {/* 12 hours badge */}
              <div className="mt-6 inline-flex items-center gap-2 rounded-full px-5 py-2.5 border" style={{ background: PAPER, borderColor: RULE }}>
                <Clock size={18} className="text-forest" />
                <span className="font-semibold text-ink-mid">
                  We&apos;ll get back to you within 12 hours
                </span>
              </div>

              {/* What happens next */}
              <div className="mt-8 max-w-md mx-auto text-left">
                <h3 className="text-sm font-semibold text-[#8a8a84] uppercase tracking-wide mb-3">
                  What happens next
                </h3>
                <div className="space-y-3">
                  {[
                    'Doctor reviews your blood work & health data',
                    'Your personalized supplement plan is prepared',
                    'You get notified via WhatsApp when ready',
                  ].map((text, i) => (
                    <div key={i} className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5" style={{ background: '#edf7f2' }}>
                        <span className="text-xs font-bold text-forest">{i + 1}</span>
                      </div>
                      <p className="text-sm text-ink-mid">{text}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => router.push('/funnel/deficiencies')}
                  className="w-full sm:w-auto px-8 py-3 rounded-xl font-bold border-2 border-forest text-forest bg-white hover:bg-forest-pale transition shadow-sm"
                >
                  View body score &amp; deficiency report
                </button>
              </div>

              <p className="mt-6 text-xs text-[#8a8a84]">
                You can close this page — we&apos;ll notify you when your report is ready.
              </p>
            </div>
          ) : (
            <div className="text-center">
              {/* Ready state */}
              <div className="inline-flex items-center justify-center w-20 h-20 rounded-full mb-5" style={{ background: '#edf7f2' }}>
                <CheckCircle size={40} className="text-forest" />
              </div>

              <h1 className="text-2xl md:text-3xl font-bold text-forest">
                Your Report is Ready!
              </h1>

              <p className="text-ink-mid mt-3 max-w-md mx-auto">
                Your personalized health report and supplement plan are ready to view.
              </p>

              <div className="mt-6 flex justify-center">
                <button
                  onClick={() => router.push('/funnel/deficiencies')}
                  className="px-10 py-3 bg-forest text-white rounded-xl font-bold shadow-sm hover:opacity-95 transition"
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

'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Header from '@/components/Header';
import { useAuth } from '@/contexts/AuthContext';
import { CheckCircle } from 'lucide-react';

type Status = 'waiting' | 'ready';

const BLACK = '#111111';
const ORANGE = '#FF4800';
const WHATSAPP_HREF =
  'https://wa.me/919536199000?text=Hi%20Uveraa%2C%20I%20just%20completed%20my%20questionnaire';

const FLOAT_ELEMENTS: { emoji: string; className: string; delay: string; size: string }[] = [
  { emoji: '🧪', className: 'top-[8%] left-[5%]', delay: '0s', size: 'text-4xl' },
  { emoji: '🩺', className: 'top-[15%] right-[8%]', delay: '2s', size: 'text-5xl' },
  { emoji: '💉', className: 'bottom-[15%] left-[8%]', delay: '4s', size: 'text-4xl' },
  { emoji: '🔬', className: 'bottom-[10%] right-[5%]', delay: '3s', size: 'text-[45px]' },
  { emoji: '⚗️', className: 'top-1/2 left-[10%]', delay: '5s', size: 'text-3xl' },
];

function hasBloodWorkDone(data: {
  bloodLab?: { locked?: boolean } | null;
  bloodTest?: { isCompleted?: boolean; status?: string } | null;
}): boolean {
  if (data.bloodLab?.locked) return true;
  if (data.bloodTest?.isCompleted) return true;
  const status = data.bloodTest?.status;
  return Boolean(
    status &&
      ['scheduled', 'sample_collected', 'processing', 'completed', 'analyzed', 'uploaded'].includes(
        status,
      ),
  );
}

export default function Funnel48hPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [status, setStatus] = useState<Status>('waiting');
  const [bloodLab, setBloodLab] = useState<{ headline: string; detail: string } | null>(null);
  const [gateReady, setGateReady] = useState(false);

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

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.push('/');
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        const res = await fetch('/api/dashboard');
        if (!res.ok) {
          if (!cancelled) setGateReady(true);
          return;
        }
        const data = await res.json();

        if (data.allowsDashboard) {
          router.replace('/dashboard');
          return;
        }
        if (!data.quizSubmitted && !data.hasPrimaryReport) {
          router.replace('/quiz');
          return;
        }
        if (!hasBloodWorkDone(data)) {
          router.replace('/funnel/blood-report');
          return;
        }

        if (data?.bloodLab?.locked) {
          setBloodLab({ headline: data.bloodLab.headline, detail: data.bloodLab.detail });
        }
      } catch {
        // Stay on page if gate check fails after auth
      } finally {
        if (!cancelled) setGateReady(true);
      }
    })();

    checkStatus();
    const interval = setInterval(checkStatus, 30000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [user, authLoading, router]);

  if (authLoading || !user || !gateReady) {
    return (
      <div className="min-h-screen bg-[#FAF8F4]">
        <Header currentPage="dashboard" showLogin={false} />
        <div className="container mx-auto px-4 sm:px-6 py-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
          <div className="h-12 w-12 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: `${ORANGE} transparent ${ORANGE} ${ORANGE}` }} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(135deg, #FFF8F0 0%, #F4F4F4 100%)' }}>
      <Header currentPage="dashboard" showLogin={false} />

      {/* Floating background elements */}
      {status === 'waiting' && (
        <div className="fixed inset-0 pointer-events-none z-0" aria-hidden="true">
          {FLOAT_ELEMENTS.map((el, i) => (
            <div
              key={i}
              className={`thankyou-float absolute opacity-[0.15] ${el.className} ${el.size}`}
              style={{ animationDelay: el.delay }}
            >
              {el.emoji}
            </div>
          ))}
        </div>
      )}

      <div className="relative z-10 px-4 sm:px-6 py-10">
        <div className="w-full max-w-[650px] mx-auto thankyou-slide-up">
          {status === 'waiting' ? (
            <>
              {/* Pulsing Uveraa logo (DNA temporarily hidden) */}
              <div className="text-center mb-10">
                <div className="relative inline-flex items-center justify-center">
                  <span
                    className="thankyou-logo-pulse absolute inset-[-18%] rounded-full"
                    style={{ background: 'rgba(255,72,0,0.22)' }}
                    aria-hidden="true"
                  />
                  <span
                    className="thankyou-logo-pulse absolute inset-[-6%] rounded-full"
                    style={{ background: 'rgba(255,72,0,0.12)', animationDelay: '0.9s' }}
                    aria-hidden="true"
                  />
                  <div
                    className="thankyou-logo-breathe relative flex h-[110px] w-[110px] sm:h-[130px] sm:w-[130px] items-center justify-center rounded-full bg-white"
                    style={{
                      boxShadow: '0 14px 36px rgba(255,72,0,0.18), 0 0 0 1px rgba(255,72,0,0.08)',
                    }}
                  >
                    <Image
                      src="/uveraa-logo.png"
                      alt="Uveraa"
                      width={64}
                      height={64}
                      className="h-14 w-14 sm:h-16 sm:w-16 object-contain"
                      priority
                    />
                  </div>
                </div>
                <p className="text-[13px] text-[#666] italic mt-5">
                  &quot;Your biology is unique. Let&apos;s honor that!&quot;
                </p>
              </div>

              {/* Headline */}
              <div className="text-center mb-10">
                <h1 className="font-dash-serif text-4xl sm:text-[44px] leading-tight mb-4" style={{ color: BLACK }}>
                  You&apos;re <span style={{ color: ORANGE }}>all set!</span>
                </h1>
                <p className="text-[15px] sm:text-base text-[#666] leading-relaxed max-w-[520px] mx-auto">
                  Thanks for filling out your questionnaire and scheduling your blood work. We&apos;re excited to build something that&apos;s truly made for you — not a generic one-size-fits-all supplement.
                </p>
              </div>

              {/* Timeline */}
              <div className="mb-10">
                <div className="text-[11px] uppercase tracking-[1.5px] font-bold mb-5" style={{ color: ORANGE }}>
                  📅 Your Timeline
                </div>
                <div className="flex flex-col gap-4">
                  {[
                    {
                      icon: '📞',
                      when: 'Right now',
                      title: 'Blood work scheduled',
                      desc: "Our team will schedule your blood work with Thyrocare. You'll get a call to confirm collection at your home.",
                    },
                    {
                      icon: '💉',
                      when: bloodLab?.headline || 'Next',
                      title: 'Blood sample collection',
                      desc:
                        bloodLab?.detail ||
                        "We'll confirm your home collection slot via WhatsApp. Quick 5-minute process — your report arrives in 7-8 hours.",
                    },
                    {
                      icon: '🔬',
                      when: 'Within 24-48 hrs of collection',
                      title: 'Doctor analyzes your blood',
                      desc: 'Our clinical team reviews all biomarkers and creates your personalized supplement stack.',
                    },
                    {
                      icon: '✨',
                      when: 'Within 24-48 hrs of collection',
                      title: 'Your plan is ready',
                      desc: 'Your personalized report, supplement plan, and Body Score sent on WhatsApp.',
                    },
                  ].map((card, i) => (
                    <div
                      key={card.title}
                      className="thankyou-slide-left bg-white rounded-[10px] px-5 py-5 flex gap-4 shadow-[0_2px_12px_rgba(0,0,0,0.06)]"
                      style={{ borderLeft: `4px solid ${ORANGE}`, animationDelay: `${0.4 + i * 0.1}s` }}
                    >
                      <div className="text-[28px] shrink-0">{card.icon}</div>
                      <div className="text-left flex-1 min-w-0">
                        <div className="text-[11px] font-bold uppercase tracking-wide mb-1" style={{ color: ORANGE }}>
                          {card.when}
                        </div>
                        <div className="text-sm font-semibold mb-1.5" style={{ color: BLACK }}>
                          {card.title}
                        </div>
                        <div className="text-xs text-[#999] leading-relaxed">{card.desc}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* CTA buttons */}
              <div className="flex flex-col gap-3 mb-8">
                <button
                  type="button"
                  onClick={() => router.push('/quiz/complete/funnel-analysis-report-generated')}
                  className="rounded-[10px] py-4 px-10 text-sm font-semibold uppercase tracking-wide text-white transition hover:-translate-y-1"
                  style={{
                    background: `linear-gradient(135deg, ${ORANGE}, #E63F00)`,
                    boxShadow: '0 8px 20px rgba(255,72,0,0.25)',
                  }}
                >
                  View Your Deficiency Report
                </button>
                <a
                  href={WHATSAPP_HREF}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-center rounded-[10px] py-3.5 px-8 text-[13px] font-semibold uppercase tracking-wide transition hover:bg-[#F4F4F4] hover:-translate-y-0.5"
                  style={{ border: `2px solid ${BLACK}`, color: BLACK }}
                >
                  Chat on WhatsApp
                </a>
              </div>

              {/* Closing message */}
              <div className="text-center px-6 py-6 rounded-[10px]" style={{ background: 'rgba(255,72,0,0.08)', border: '1px solid rgba(255,72,0,0.2)' }}>
                <div className="text-2xl mb-3">🎉</div>
                <div className="text-[13px] font-bold mb-2" style={{ color: BLACK }}>
                  That&apos;s it for now!
                </div>
                <p className="text-xs text-[#666] leading-relaxed">
                  Relax. You don&apos;t need to do anything else. Thyrocare will call you within 24 hours. Once your report is ready, we&apos;ll notify you on WhatsApp with your personalized plan.
                </p>
              </div>
            </>
          ) : (
            <div className="text-center py-8">
              <div className="inline-flex items-center justify-center w-20 h-20 rounded-full mb-5" style={{ background: '#FFF5F0' }}>
                <CheckCircle size={40} style={{ color: ORANGE }} />
              </div>

              <h1 className="font-dash-serif text-3xl sm:text-4xl mb-3" style={{ color: BLACK }}>
                Your Report is Ready!
              </h1>

              <p className="text-[#666] mt-2 max-w-md mx-auto">
                Your personalized health report and supplement plan are ready to view.
              </p>

              <div className="mt-8 flex justify-center">
                <button
                  onClick={() => router.push('/quiz/complete/funnel-analysis-report-generated')}
                  className="rounded-[10px] py-4 px-10 text-sm font-semibold uppercase tracking-wide text-white transition hover:-translate-y-1"
                  style={{
                    background: `linear-gradient(135deg, ${ORANGE}, #E63F00)`,
                    boxShadow: '0 8px 20px rgba(255,72,0,0.25)',
                  }}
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

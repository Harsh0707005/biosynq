'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Header from '@/components/Header';
import { useAuth } from '@/contexts/AuthContext';
import Select, { type SelectOption } from '@/components/inputs/Select';
import { Calendar, CheckCircle, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addIstCalendarDays,
  getIstClock,
  isBookingDateBlockedByNextDayCutoff,
} from '@/lib/time/ist';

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

const TIME_OPTIONS: SelectOption[] = [
  { value: '07:00 AM - 08:00 AM', label: '07:00 AM - 08:00 AM' },
  { value: '08:00 AM - 09:00 AM', label: '08:00 AM - 09:00 AM' },
  { value: '09:00 AM - 10:00 AM', label: '09:00 AM - 10:00 AM' },
  { value: '10:00 AM - 11:00 AM', label: '10:00 AM - 11:00 AM' },
  { value: '11:00 AM - 12:00 PM', label: '11:00 AM - 12:00 PM' },
];

function toIsoDateOnly(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDateLabel(d: Date): string {
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  });
}

function parseIsoDateOnly(iso: string): Date | null {
  if (!iso) return null;
  const d = new Date(`${iso}T12:00:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d;
}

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
  const [bloodLab, setBloodLab] = useState<{
    headline: string;
    detail: string;
    canReschedule?: boolean;
    requestedDate?: string | null;
    requestedTime?: string | null;
  } | null>(null);
  const [gateReady, setGateReady] = useState(false);

  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [updateLoading, setUpdateLoading] = useState(false);
  const [updateError, setUpdateError] = useState('');
  const [updateSuccess, setUpdateSuccess] = useState('');

  const DATE_OPTIONS: SelectOption[] = (() => {
    const out: SelectOption[] = [];
    const now = new Date();
    const todayKey = getIstClock(now).dateKey;
    for (let i = 0; i < 14; i++) {
      const key = addIstCalendarDays(todayKey, i);
      if (isBookingDateBlockedByNextDayCutoff(key, now)) continue;
      const d = new Date(`${key}T12:00:00+05:30`);
      out.push({ value: key, label: formatDateLabel(d) });
    }
    return out;
  })();
  const allowedDateSet = new Set(DATE_OPTIONS.map((opt) => opt.value));
  const selectedDateObj = parseIsoDateOnly(date);

  const calendarDays = (() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startWeekday = firstDay.getDay();
    const start = new Date(year, month, 1 - startWeekday);
    const days: Date[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      days.push(d);
    }
    return days;
  })();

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

  const applyBloodLabFromDashboard = (lab: {
    headline?: string;
    detail?: string;
    canReschedule?: boolean;
    requestedDate?: string | null;
    requestedTime?: string | null;
  }) => {
    setBloodLab({
      headline: lab.headline || '',
      detail: lab.detail || '',
      canReschedule: Boolean(lab.canReschedule),
      requestedDate: lab.requestedDate ?? null,
      requestedTime: lab.requestedTime ?? null,
    });
    if (lab.canReschedule) {
      if (lab.requestedDate) setDate(lab.requestedDate);
      if (lab.requestedTime) setTime(lab.requestedTime);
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

        if (data?.bloodLab?.locked && !cancelled) {
          applyBloodLabFromDashboard(data.bloodLab);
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

  // Drop a previously selected date if the 22:00 IST next-day cutoff now blocks it.
  useEffect(() => {
    if (!date) return;
    const now = new Date();
    const todayKey = getIstClock(now).dateKey;
    const maxKey = addIstCalendarDays(todayKey, 13);
    if (
      isBookingDateBlockedByNextDayCutoff(date, now) ||
      date < todayKey ||
      date > maxKey
    ) {
      setDate('');
      setTime('');
    }
  }, [date]);

  const handleUpdateBooking = async () => {
    setUpdateError('');
    setUpdateSuccess('');
    if (!date || !time) {
      setUpdateError('Please choose a date and time.');
      return;
    }
    setUpdateLoading(true);
    try {
      const resp = await fetch('/api/booking/update', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, time }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Could not update your appointment. Please try again.');
      }
      const slotLabel = selectedDateObj ? formatDateLabel(selectedDateObj) : date;
      setUpdateSuccess(`Your home collection is now scheduled for ${slotLabel} (${time}).`);
      setBloodLab((prev) =>
        prev
          ? {
              ...prev,
              requestedDate: date,
              requestedTime: time,
              detail: `Preferred slot: ${slotLabel} · ${time}`,
            }
          : prev,
      );

      // Refresh dashboard data so the timeline card stays in sync with the server.
      try {
        const refresh = await fetch('/api/dashboard');
        if (refresh.ok) {
          const refreshed = await refresh.json();
          if (refreshed?.bloodLab?.locked) {
            applyBloodLabFromDashboard(refreshed.bloodLab);
          }
        }
      } catch {
        /* local state already updated */
      }
    } catch (e: unknown) {
      setUpdateError(e instanceof Error ? e.message : 'Could not update your appointment.');
    } finally {
      setUpdateLoading(false);
    }
  };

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

              {/* Update appointment */}
              {bloodLab?.canReschedule ? (
                <div className="mb-10 bg-white rounded-[10px] px-5 py-6 shadow-[0_2px_12px_rgba(0,0,0,0.06)]">
                  <div className="text-[11px] uppercase tracking-[1.5px] font-bold mb-2" style={{ color: ORANGE }}>
                    Update appointment
                  </div>
                  <p className="text-xs text-[#666] leading-relaxed mb-5">
                    Need a different slot? Pick a new date and time below. Your current preferred slot is shown in the timeline above.
                  </p>

                  {updateError ? (
                    <div className="mb-4 rounded-[10px] border border-rose-200 bg-rose-50 px-4 py-3 text-rose-700 text-sm">
                      {updateError}
                    </div>
                  ) : null}

                  {updateSuccess ? (
                    <div className="mb-4 rounded-[10px] border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800 text-sm">
                      {updateSuccess}
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                    <div className="relative">
                      <label className="block text-sm font-medium mb-1" style={{ color: BLACK }}>
                        New date <span style={{ color: ORANGE }}>*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setCalendarOpen((v) => !v)}
                        className="w-full rounded-[10px] border border-[#E5E5E5] px-4 py-3 bg-white focus:outline-none focus:ring-2 focus:ring-[#FF4800]/40 text-left flex items-center justify-between"
                      >
                        <span className={date ? 'text-[#111]' : 'text-[#999]'}>
                          {selectedDateObj ? formatDateLabel(selectedDateObj) : 'Select date'}
                        </span>
                        <Calendar size={16} className="text-[#999]" />
                      </button>
                      {calendarOpen ? (
                        <div className="absolute z-20 mt-2 w-full sm:w-[320px] rounded-[10px] border border-[#E5E5E5] bg-white shadow-xl p-3">
                          <div className="flex items-center justify-between mb-2">
                            <button
                              type="button"
                              onClick={() =>
                                setCalendarMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))
                              }
                              className="h-8 w-8 rounded-[8px] border border-[#E5E5E5] text-[#666] hover:bg-[#FAF8F4] flex items-center justify-center"
                            >
                              <ChevronLeft size={16} />
                            </button>
                            <div className="text-sm font-semibold" style={{ color: BLACK }}>
                              {calendarMonth.toLocaleDateString('en-IN', {
                                month: 'long',
                                year: 'numeric',
                              })}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setCalendarMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))
                              }
                              className="h-8 w-8 rounded-[8px] border border-[#E5E5E5] text-[#666] hover:bg-[#FAF8F4] flex items-center justify-center"
                            >
                              <ChevronRight size={16} />
                            </button>
                          </div>
                          <div className="grid grid-cols-7 gap-1 mb-1">
                            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                              <div key={d} className="text-[11px] text-[#999] text-center py-1">
                                {d}
                              </div>
                            ))}
                          </div>
                          <div className="grid grid-cols-7 gap-1">
                            {calendarDays.map((d) => {
                              const iso = toIsoDateOnly(d);
                              const isCurrentMonth = d.getMonth() === calendarMonth.getMonth();
                              const isAllowed = allowedDateSet.has(iso);
                              const isSelected = date === iso;
                              return (
                                <button
                                  key={iso}
                                  type="button"
                                  disabled={!isAllowed}
                                  onClick={() => {
                                    if (!isAllowed) return;
                                    setDate(iso);
                                    setCalendarOpen(false);
                                  }}
                                  className={`h-9 rounded-[8px] text-sm transition ${
                                    isSelected
                                      ? 'text-white'
                                      : isAllowed
                                        ? 'text-[#333] hover:bg-[#FFF5F0]'
                                        : 'text-[#CCC] cursor-not-allowed'
                                  } ${!isCurrentMonth ? 'opacity-50' : ''}`}
                                  style={isSelected ? { background: ORANGE } : undefined}
                                >
                                  {d.getDate()}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : null}
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1" style={{ color: BLACK }}>
                        New time <span style={{ color: ORANGE }}>*</span>
                      </label>
                      <Select
                        value={time}
                        onChange={setTime}
                        options={TIME_OPTIONS}
                        placeholder="Select"
                        buttonClassName="w-full rounded-[10px]"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleUpdateBooking}
                    disabled={updateLoading || !date || !time}
                    className="mt-6 w-full rounded-[10px] py-3.5 px-8 text-[13px] font-semibold uppercase tracking-wide text-white transition hover:-translate-y-0.5 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:translate-y-0"
                    style={{
                      background: `linear-gradient(135deg, ${ORANGE}, #E63F00)`,
                      boxShadow: '0 8px 20px rgba(255,72,0,0.25)',
                    }}
                  >
                    {updateLoading ? 'Updating…' : 'Update appointment'}
                  </button>
                </div>
              ) : null}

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

'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import { useAuth } from '@/contexts/AuthContext';
import Select, { type SelectOption } from '@/components/inputs/Select';

type Mode = 'choose' | 'upload' | 'schedule' | 'success';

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
  });
}

const TIME_OPTIONS: SelectOption[] = [
  { value: '07:00 AM - 08:00 AM', label: '07:00 AM - 08:00 AM' },
  { value: '08:00 AM - 09:00 AM', label: '08:00 AM - 09:00 AM' },
  { value: '09:00 AM - 10:00 AM', label: '09:00 AM - 10:00 AM' },
  { value: '10:00 AM - 11:00 AM', label: '10:00 AM - 11:00 AM' },
  { value: '11:00 AM - 12:00 PM', label: '11:00 AM - 12:00 PM' },
];

export default function FunnelBloodReportPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [mode, setMode] = useState<Mode>('choose');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [dashLoading, setDashLoading] = useState(true);
  const [existingLab, setExistingLab] = useState<{
    headline: string;
    detail: string;
    updatedAt: string | null;
  } | null>(null);

  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [address, setAddress] = useState('');

  const DATE_OPTIONS: SelectOption[] = (() => {
    const out: SelectOption[] = [];
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    for (let i = 0; i < 14; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() + i);
      out.push({ value: toIsoDateOnly(d), label: formatDateLabel(d) });
    }
    return out;
  })();

  useEffect(() => {
    if (authLoading) return;
    if (!user) router.push('/');
  }, [user, router, authLoading]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setDashLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/dashboard');
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        if (data.bloodLab?.locked) {
          setExistingLab({
            headline: data.bloodLab.headline,
            detail: data.bloodLab.detail,
            updatedAt: data.bloodLab.updatedAt ?? null,
          });
        }
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setDashLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, authLoading]);

  const handleUpload = async (file: File) => {
    setErrorMessage('');
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const resp = await fetch('/api/blood-test/upload', {
        method: 'POST',
        body: formData,
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data?.error || 'Upload failed. Please try again.');
      }
      setMode('success');
    } catch (e: any) {
      setErrorMessage(e?.message || 'Upload failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSchedule = async () => {
    setErrorMessage('');
    if (!date || !time || !address.trim()) {
      setErrorMessage('Please fill date, time and address.');
      return;
    }
    setLoading(true);
    try {
      // Reuse existing booking endpoint
      const resp = await fetch('/api/booking/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, time, address }),
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data?.error || 'Scheduling failed. Please try again.');
      }
      setMode('success');
    } catch (e: any) {
      setErrorMessage(e?.message || 'Scheduling failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 flex flex-col">
        <Header currentPage="dashboard" showLogin={false} />
        <div className="flex-1 flex items-center justify-center pt-24">
          <div className="w-10 h-10 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  if (user && dashLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 flex flex-col">
        <Header currentPage="dashboard" showLogin={false} />
        <div className="flex-1 flex items-center justify-center pt-24">
          <div className="w-10 h-10 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  if (existingLab) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50">
        <Header currentPage="dashboard" showLogin={false} />
        <div className="container mx-auto px-4 sm:px-6 pt-24 md:pt-28 pb-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
          <div className="bg-white rounded-2xl md:rounded-3xl shadow-xl p-6 md:p-10 w-full max-w-lg text-center">
            <h1 className="text-xl md:text-2xl font-bold text-slate-900">{existingLab.headline}</h1>
            <p className="text-slate-600 mt-3 text-sm leading-relaxed">{existingLab.detail}</p>
            {existingLab.updatedAt ? (
              <p className="text-xs text-slate-400 mt-2">
                Last updated{' '}
                {new Date(existingLab.updatedAt).toLocaleString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            ) : null}
            <p className="text-xs text-slate-500 mt-4">
              You already have a blood test upload or booking. You cannot submit again from here.
            </p>
            <button
              type="button"
              onClick={() => router.push('/dashboard')}
              className="mt-6 w-full py-3 rounded-xl bg-teal-600 text-white font-semibold hover:bg-teal-700 transition"
            >
              Back to dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50">
      <Header currentPage="dashboard" showLogin={false} />
      <div className="container mx-auto px-4 sm:px-6 pt-24 md:pt-28 pb-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
        <div className="bg-white rounded-2xl md:rounded-3xl shadow-xl p-6 md:p-10 w-full max-w-[920px]">
          <div className="mb-6">
            <button
              type="button"
              onClick={() => router.push('/funnel/deficiencies')}
              className="text-sm font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1.5 relative z-10"
            >
              <span aria-hidden>←</span> Back to body score report
            </button>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900 text-center">
            Do you have a blood report?
          </h1>
          <p className="text-slate-600 mt-2 text-center">
            This helps our doctor validate markers and finalize your plan.
          </p>

          {errorMessage ? (
            <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-700 text-sm max-w-2xl mx-auto">
              {errorMessage}
            </div>
          ) : null}

          {mode === 'choose' ? (
            <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
              <button
                type="button"
                onClick={() => setMode('upload')}
                className="bg-white p-7 rounded-2xl shadow-md hover:shadow-xl transition-all border-2 border-slate-200 hover:border-teal-500 text-left"
              >
                <div className="font-bold text-xl text-slate-900 mb-2">
                  Upload existing report
                </div>
                <div className="text-slate-600 text-sm">
                  Upload a PDF/photo of your recent blood report.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMode('schedule')}
                className="bg-white p-7 rounded-2xl shadow-md hover:shadow-xl transition-all border-2 border-slate-200 hover:border-teal-500 text-left"
              >
                <div className="font-bold text-xl text-slate-900 mb-2">
                  I don’t have a report
                </div>
                <div className="text-slate-600 text-sm">
                  Request a Thyrocare home blood test pickup.
                </div>
              </button>
            </div>
          ) : null}

          {mode === 'upload' ? (
            <div className="mt-8 max-w-3xl mx-auto">
              <div className="flex items-center justify-between mb-4 relative z-10">
                <button
                  type="button"
                  onClick={() => setMode('choose')}
                  className="text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  ← Back
                </button>
              </div>

              <div className="border-2 border-dashed border-slate-300 rounded-2xl p-10 text-center hover:bg-slate-50 transition-colors relative">
                <p className="text-slate-800 font-semibold mb-2">
                  Upload your blood report
                </p>
                <p className="text-xs text-slate-500">
                  PDF / JPG / PNG. Max ~5MB.
                </p>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  disabled={loading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUpload(f);
                  }}
                />
              </div>

              {loading ? (
                <p className="text-center mt-4 text-teal-600 animate-pulse">
                  Uploading…
                </p>
              ) : null}
            </div>
          ) : null}

          {mode === 'schedule' ? (
            <div className="mt-8 max-w-3xl mx-auto">
              <div className="flex items-center justify-between mb-4 relative z-10">
                <button
                  type="button"
                  onClick={() => setMode('choose')}
                  className="text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  ← Back
                </button>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4 text-slate-700 text-sm">
                We’ll try to get your preferred appointment time. If it’s not
                available, we’ll update you to reschedule with available slots.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 mt-6">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Preferred date
                  </label>
                  <Select
                    value={date}
                    onChange={setDate}
                    options={DATE_OPTIONS}
                    placeholder="Select"
                    buttonClassName="w-full"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Preferred time
                  </label>
                  <Select
                    value={time}
                    onChange={setTime}
                    options={TIME_OPTIONS}
                    placeholder="Select"
                    buttonClassName="w-full"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Address
                  </label>
                  <textarea
                    rows={3}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Full address with pincode"
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>
                <div className="sm:col-span-2 flex justify-center pt-2">
                  <button
                    onClick={handleSchedule}
                    disabled={loading}
                    className="px-10 py-3 bg-linear-to-r from-teal-500 to-cyan-500 text-white rounded-xl font-bold shadow-lg hover:shadow-xl transition disabled:opacity-60"
                  >
                    {loading ? 'Submitting…' : 'Confirm request'}
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {mode === 'success' ? (
            <div className="mt-8 max-w-3xl mx-auto text-center">
              <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h2 className="text-xl md:text-2xl font-bold text-slate-900">
                Thanks for submitting!
              </h2>
              <p className="text-slate-600 mt-3 max-w-md mx-auto">
                Our doctor will analyze your report and get back to you within{' '}
                <span className="font-semibold text-slate-800">12 hours</span>.
              </p>
              <p className="text-sm text-slate-500 mt-2">
                We&apos;ll notify you via WhatsApp once your personalized plan is ready.
              </p>
              <div className="mt-7 flex justify-center">
                <button
                  onClick={() => router.push('/funnel/48h')}
                  className="px-10 py-3 bg-linear-to-r from-teal-500 to-cyan-500 text-white rounded-xl font-bold shadow-lg hover:shadow-xl transition"
                >
                  Got it
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}


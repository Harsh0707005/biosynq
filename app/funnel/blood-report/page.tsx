'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Script from 'next/script';
import Header from '@/components/Header';
import { useAuth } from '@/contexts/AuthContext';
import Select, { type SelectOption } from '@/components/inputs/Select';
import { Calendar, CheckCircle2, ChevronLeft, ChevronRight, CloudUpload, FlaskConical, ShieldCheck } from 'lucide-react';
import { ipdStateAllowsDashboard } from '@/lib/ipd/dashboardAccess';
import {
  addIstCalendarDays,
  getIstClock,
  isBookingDateBlockedByNextDayCutoff,
} from '@/lib/time/ist';

type Mode = 'choose' | 'upload' | 'schedule' | 'manage' | 'success';
const DEFAULT_THYROCARE_BOOKING_PRICE_INR = 1200;
const DASHBOARD_PAPER = '#f7f4ee';
const DASHBOARD_RULE = '#e4e0d8';
const DASHBOARD_CARD = '#fcfbf8';
const FOREST = '#1e4a30';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function toIsoDateOnly(d: Date): string {
  // Civil YYYY-MM-DD for calendar cells (local construction); slot availability uses IST helpers.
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
  // Noon IST so the calendar day is stable across UTC offsets.
  const d = new Date(`${iso}T12:00:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d;
}

const TIME_OPTIONS: SelectOption[] = [
  { value: '07:00 AM - 08:00 AM', label: '07:00 AM - 08:00 AM' },
  { value: '08:00 AM - 09:00 AM', label: '08:00 AM - 09:00 AM' },
  { value: '09:00 AM - 10:00 AM', label: '09:00 AM - 10:00 AM' },
  { value: '10:00 AM - 11:00 AM', label: '10:00 AM - 11:00 AM' },
  { value: '11:00 AM - 12:00 PM', label: '11:00 AM - 12:00 PM' },
];

function FunnelBloodReportContent({ forcedInitialMode }: { forcedInitialMode?: Mode } = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  // WhatsApp CTA buttons (schedule_bloodwork, etc.) deep-link straight into a tab,
  // skipping the choose-a-path screen. Semantic-slug routes (/upload, /blood-work-booking)
  // force the mode directly instead of relying on the query param.
  const requestedTab = searchParams.get('tab');
  const initialMode: Mode =
    forcedInitialMode ?? (requestedTab === 'upload' || requestedTab === 'schedule' ? requestedTab : 'choose');
  const [mode, setMode] = useState<Mode>(initialMode);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [dashLoading, setDashLoading] = useState(true);
  const [existingLab, setExistingLab] = useState<{
    headline: string;
    detail: string;
    updatedAt: string | null;
    canReschedule?: boolean;
    requestedDate?: string | null;
    requestedTime?: string | null;
    collectionAddress?: string | null;
  } | null>(null);
  const [updateSuccess, setUpdateSuccess] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [appointmentCancelled, setAppointmentCancelled] = useState(false);

  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [mainAddress, setMainAddress] = useState('');
  const [pincode, setPincode] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pincodeLookupStatus, setPincodeLookupStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [paymentDone, setPaymentDone] = useState(false);
  const [thyrocarePriceInr, setThyrocarePriceInr] = useState(DEFAULT_THYROCARE_BOOKING_PRICE_INR);
  const [promoCode, setPromoCode] = useState('');
  const [promoApplying, setPromoApplying] = useState(false);
  const [payableThyrocarePriceInr, setPayableThyrocarePriceInr] = useState(DEFAULT_THYROCARE_BOOKING_PRICE_INR);
  const [promoDiscountInr, setPromoDiscountInr] = useState(0);
  const [appliedPromoCode, setAppliedPromoCode] = useState<string | null>(null);
  const [successCtaHref, setSuccessCtaHref] = useState('/funnel/48h');
  const [successCtaLabel, setSuccessCtaLabel] = useState('Got it');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const openedFrom = searchParams.get('from');
  const backHref =
    openedFrom === 'dashboard-account'
      ? '/dashboard?tab=account'
      : openedFrom === 'dashboard'
        ? '/dashboard'
        : '/quiz/complete/funnel-analysis-report-generated';
  const backLabel =
    openedFrom?.startsWith('dashboard') ? 'Back to dashboard' : 'Back to body score report';

  const resolvePostSubmitDestination = async () => {
    if (openedFrom === 'dashboard-account') {
      return { href: '/dashboard?tab=account', label: 'Back to dashboard', immediate: true };
    }
    if (openedFrom === 'dashboard') {
      return { href: '/dashboard', label: 'Back to dashboard', immediate: true };
    }
    try {
      const res = await fetch('/api/ipd/status');
      if (res.ok) {
        const data = await res.json();
        if (ipdStateAllowsDashboard(data?.state)) {
          return { href: '/dashboard', label: 'Back to dashboard', immediate: true };
        }
      }
    } catch {
      /* fallback below */
    }
    return { href: '/funnel/48h', label: 'Got it', immediate: false };
  };

  const DATE_OPTIONS: SelectOption[] = (() => {
    const out: SelectOption[] = [];
    const now = new Date();
    const todayKey = getIstClock(now).dateKey;
    for (let i = 0; i < 14; i++) {
      const key = addIstCalendarDays(todayKey, i);
      // After 22:00 IST, hide every slot on the next IST calendar day.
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

  useEffect(() => {
    if (authLoading) return;
    if (!user) router.push('/');
  }, [user, router, authLoading]);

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

  // Semantic thank-you URL for Meta ads tracking — paid vs pay-at-collection are distinct.
  useEffect(() => {
    if (mode !== 'success') return;
    const path = paymentDone
      ? '/funnel/blood-work-confirmed-thank-you'
      : '/funnel/blood-work-scheduled-thank-you';
    if (window.location.pathname !== path) {
      window.history.replaceState(null, '', path);
    }
  }, [mode, paymentDone]);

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
          const lab = data.bloodLab;
          setExistingLab({
            headline: lab.headline,
            detail: lab.detail,
            updatedAt: lab.updatedAt ?? null,
            canReschedule: Boolean(lab.canReschedule),
            requestedDate: lab.requestedDate ?? null,
            requestedTime: lab.requestedTime ?? null,
            collectionAddress: lab.collectionAddress ?? null,
          });
          if (lab.canReschedule) {
            if (lab.requestedDate) setDate(lab.requestedDate);
            if (lab.requestedTime) setTime(lab.requestedTime);
          }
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

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/blood-test/price');
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        const p = Number(data?.priceInr);
        if (Number.isFinite(p) && p > 0) {
          const rounded = Math.round(p);
          setThyrocarePriceInr(rounded);
          setPayableThyrocarePriceInr(rounded);
        }
      } catch {
        /* fallback to default */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-fill city/state from pincode — plain postal lookup, no maps integration.
  useEffect(() => {
    if (!/^\d{6}$/.test(pincode)) {
      setPincodeLookupStatus('idle');
      return;
    }
    let cancelled = false;
    setPincodeLookupStatus('loading');
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/pincode/${pincode}`);
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok) {
          setCity(data.city ?? '');
          setState(data.state ?? '');
          setPincodeLookupStatus('idle');
        } else {
          setPincodeLookupStatus('error');
        }
      } catch {
        if (!cancelled) setPincodeLookupStatus('error');
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pincode]);

  const addressComplete = Boolean(mainAddress.trim() && pincode.trim() && city.trim() && state.trim());
  const fullAddress = `${mainAddress.trim()}, ${city.trim()}, ${state.trim()} - ${pincode.trim()}`;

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
      const next = await resolvePostSubmitDestination();
      if (next.immediate) {
        router.push(next.href);
        return;
      }
      setSuccessCtaHref(next.href);
      setSuccessCtaLabel(next.label);
      setMode('success');
    } catch (e: unknown) {
      setErrorMessage(e instanceof Error ? e.message : 'Upload failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const applyPromoCode = async () => {
    setPromoApplying(true);
    setErrorMessage('');
    try {
      const orderResp = await fetch('/api/blood-test/payment/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ promoCode }),
      });
      const orderData = await orderResp.json().catch(() => ({}));
      if (!orderResp.ok) throw new Error(orderData?.error || 'Could not apply promo code.');
      setPayableThyrocarePriceInr(Number(orderData.amount) || thyrocarePriceInr);
      setPromoDiscountInr(Number(orderData.discountAmount) || 0);
      setAppliedPromoCode(orderData.promoCode || null);
    } catch (e: unknown) {
      setPayableThyrocarePriceInr(thyrocarePriceInr);
      setPromoDiscountInr(0);
      setAppliedPromoCode(null);
      setErrorMessage(e instanceof Error ? e.message : 'Could not apply promo code.');
    } finally {
      setPromoApplying(false);
    }
  };

  const createBooking = async (paymentType: 'prepaid' | 'postpaid' = 'prepaid') => {
    const resp = await fetch('/api/booking/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date,
        time,
        address: fullAddress,
        mainAddress: mainAddress.trim(),
        city: city.trim(),
        state: state.trim(),
        pincode: pincode.trim(),
        paymentType,
      }),
    });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(
        data?.error ||
          (paymentType === 'prepaid'
            ? 'Payment received but booking failed. Please contact support to confirm your slot.'
            : 'Booking failed. Please try again.'),
      );
    }
    if (paymentType === 'prepaid') setPaymentDone(true);
    const next = await resolvePostSubmitDestination();
    if (next.immediate) {
      router.push(next.href);
      return;
    }
    setSuccessCtaHref(next.href);
    setSuccessCtaLabel(next.label);
    setMode('success');
  };

  const handlePostpaidBooking = async () => {
    setErrorMessage('');
    if (!date || !time || !addressComplete) {
      setErrorMessage('Please fill date, time, and your full address (including pincode, city, state).');
      return;
    }
    setLoading(true);
    try {
      await createBooking('postpaid');
    } catch (e: unknown) {
      setErrorMessage(e instanceof Error ? e.message : 'Booking failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const verifyThyrocarePayment = async (
    orderId: string,
    paymentId: string,
    isMock: boolean,
    signature?: string,
  ) => {
    const verifyResp = await fetch('/api/blood-test/payment/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, paymentId, signature, isMock }),
    });
    if (!verifyResp.ok) {
      const data = await verifyResp.json().catch(() => ({}));
      throw new Error(data?.error || 'Payment verification failed. Please try again.');
    }
  };

  const handleUpdateBooking = async () => {
    setErrorMessage('');
    setUpdateSuccess('');
    if (!date || !time) {
      setErrorMessage('Please choose a date and time.');
      return;
    }
    setLoading(true);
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
      setExistingLab((prev) =>
        prev
          ? {
              ...prev,
              requestedDate: date,
              requestedTime: time,
              detail: `Preferred slot: ${slotLabel} · ${time}`,
              updatedAt: new Date().toISOString(),
            }
          : prev,
      );
    } catch (e: unknown) {
      setErrorMessage(e instanceof Error ? e.message : 'Could not update your appointment.');
    } finally {
      setLoading(false);
    }
  };

  const handleCancelBooking = async () => {
    setErrorMessage('');
    setUpdateSuccess('');
    setLoading(true);
    try {
      const resp = await fetch('/api/booking/cancel', { method: 'POST' });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Could not cancel your appointment. Please try again.');
      }
      setConfirmCancel(false);
      setAppointmentCancelled(true);
      setExistingLab(null);
    } catch (e: unknown) {
      setErrorMessage(e instanceof Error ? e.message : 'Could not cancel your appointment.');
      setConfirmCancel(false);
    } finally {
      setLoading(false);
    }
  };

  const handleSchedule = async () => {
    setErrorMessage('');
    if (!date || !time || !addressComplete) {
      setErrorMessage('Please fill date, time, and your full address (including pincode, city, state).');
      return;
    }
    setLoading(true);
    try {
      const orderResp = await fetch('/api/blood-test/payment/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: thyrocarePriceInr, currency: 'INR', promoCode }),
      });
      const orderData = await orderResp.json().catch(() => ({}));
      if (!orderResp.ok) {
        throw new Error(orderData?.error || 'Could not start payment. Please try again.');
      }

      if (orderData.isMock) {
        await verifyThyrocarePayment(orderData.orderId, 'mock_payment_id', true);
        await createBooking('prepaid');
        return;
      }

      if (!window.Razorpay) {
        throw new Error('Payment service is loading. Please try again.');
      }

      const options = {
        key: orderData.key,
        amount: Math.round(Number(orderData.amount) * 100),
        currency: orderData.currency,
        name: 'Uveraa',
        description: 'Thyrocare home blood test booking',
        order_id: orderData.orderId,
        prefill: {
          name: user?.name || '',
          contact: user?.phoneNumber || '',
        },
        handler: async (response: {
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            await verifyThyrocarePayment(
              orderData.orderId,
              response.razorpay_payment_id,
              false,
              response.razorpay_signature,
            );
            await createBooking('prepaid');
          } catch (e: unknown) {
            setErrorMessage(e instanceof Error ? e.message : 'Payment succeeded but booking failed.');
          } finally {
            setLoading(false);
          }
        },
        modal: {
          ondismiss: () => {
            setLoading(false);
          },
        },
        theme: { color: FOREST },
      };

      const rzp = new window.Razorpay(options);
      rzp.open();
    } catch (e: unknown) {
      setErrorMessage(e instanceof Error ? e.message : 'Payment or booking failed. Please try again.');
      setLoading(false);
    } finally {
      // Keep loading active while Razorpay modal is open.
    }
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-screen flex flex-col" style={{ background: DASHBOARD_PAPER }}>
        <Header currentPage="dashboard" showLogin={false} />
        <div className="flex-1 flex items-center justify-center pt-24">
          <div className="w-10 h-10 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  if (user && dashLoading) {
    return (
      <div className="min-h-screen flex flex-col" style={{ background: DASHBOARD_PAPER }}>
        <Header currentPage="dashboard" showLogin={false} />
        <div className="flex-1 flex items-center justify-center pt-24">
          <div className="w-10 h-10 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  if (appointmentCancelled) {
    return (
      <div className="min-h-screen" style={{ background: DASHBOARD_PAPER }}>
        <Header currentPage="dashboard" showLogin={false} />
        <div className="container mx-auto px-4 sm:px-6 pt-24 md:pt-28 pb-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
          <div
            className="rounded-3xl shadow-xl p-6 md:p-10 w-full max-w-xl text-center"
            style={{ background: DASHBOARD_CARD, border: `1px solid ${DASHBOARD_RULE}` }}
          >
            <div className="mx-auto mb-4 h-12 w-12 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center">
              <CheckCircle2 size={24} />
            </div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900">
              Your appointment has been cancelled
            </h1>
            <p className="text-slate-600 mt-3 text-sm leading-relaxed">
              Your Thyrocare home collection is no longer scheduled. You can book a new slot anytime.
            </p>
            <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
              <button
                type="button"
                onClick={() => {
                  setAppointmentCancelled(false);
                  setMode('schedule');
                  setDate('');
                  setTime('');
                  setErrorMessage('');
                }}
                className="w-full sm:w-auto px-8 py-3 rounded-xl text-white font-semibold transition"
                style={{ background: FOREST }}
              >
                Book a new appointment
              </button>
              <button
                type="button"
                onClick={() => router.push('/dashboard')}
                className="w-full sm:w-auto px-8 py-3 rounded-xl font-semibold border-2 transition"
                style={{ borderColor: FOREST, color: FOREST, background: 'white' }}
              >
                Back to dashboard
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (existingLab && !existingLab.canReschedule) {
    return (
      <div className="min-h-screen" style={{ background: DASHBOARD_PAPER }}>
        <Header currentPage="dashboard" showLogin={false} />
        <div className="container mx-auto px-4 sm:px-6 pt-24 md:pt-28 pb-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
          <div
            className="rounded-3xl shadow-xl p-6 md:p-10 w-full max-w-xl text-center"
            style={{ background: DASHBOARD_CARD, border: `1px solid ${DASHBOARD_RULE}` }}
          >
            <div className="mx-auto mb-4 h-12 w-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 size={24} />
            </div>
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
              className="mt-6 w-full py-3 rounded-xl text-white font-semibold transition"
              style={{ background: FOREST }}
            >
              Back to dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (existingLab?.canReschedule) {
    const currentDateLabel = existingLab.requestedDate
      ? formatDateLabel(parseIsoDateOnly(existingLab.requestedDate) ?? new Date())
      : '—';

    return (
      <div className="min-h-screen" style={{ background: DASHBOARD_PAPER }}>
        <Header currentPage="dashboard" showLogin={false} />
        <div className="container mx-auto px-4 sm:px-6 pt-24 md:pt-28 pb-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
          <div
            className="rounded-3xl shadow-xl p-6 md:p-10 w-full max-w-3xl"
            style={{ background: DASHBOARD_CARD, border: `1px solid ${DASHBOARD_RULE}` }}
          >
            <div className="mb-6 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => router.push(backHref)}
                className="text-sm font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1.5"
              >
                <span aria-hidden>←</span> {backLabel}
              </button>
              <div className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold" style={{ borderColor: '#cfe0d6', background: '#edf7f2', color: FOREST }}>
                <Calendar size={14} />
                Scheduled test
              </div>
            </div>

            <div className="text-center max-w-xl mx-auto">
              <h1 className="text-2xl md:text-3xl font-bold text-slate-900">{existingLab.headline}</h1>
              <p className="text-slate-600 mt-2 text-sm leading-relaxed">{existingLab.detail}</p>
            </div>

            <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4 text-sm text-slate-700 space-y-2">
              <p>
                <span className="font-semibold text-slate-900">Current slot:</span>{' '}
                {currentDateLabel}
                {existingLab.requestedTime ? ` · ${existingLab.requestedTime}` : ''}
              </p>
              {existingLab.collectionAddress ? (
                <p>
                  <span className="font-semibold text-slate-900">Collection address:</span>{' '}
                  {existingLab.collectionAddress}
                </p>
              ) : null}
            </div>

            {errorMessage ? (
              <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-700 text-sm">
                {errorMessage}
              </div>
            ) : null}

            {updateSuccess ? (
              <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800 text-sm">
                {updateSuccess}
              </div>
            ) : null}

            <div className="mt-6">
              <p className="text-sm font-semibold text-slate-800 mb-4">Change date or time</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5">
                <div className="relative">
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    New date <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setCalendarOpen((v) => !v)}
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-400 text-left flex items-center justify-between"
                  >
                    <span className={date ? 'text-slate-900' : 'text-slate-400'}>
                      {selectedDateObj ? formatDateLabel(selectedDateObj) : 'Select date'}
                    </span>
                    <Calendar size={16} className="text-slate-500" />
                  </button>
                  {calendarOpen ? (
                    <div className="absolute z-20 mt-2 w-full sm:w-[320px] rounded-2xl border border-slate-200 bg-white shadow-xl p-3">
                      <div className="flex items-center justify-between mb-2">
                        <button
                          type="button"
                          onClick={() =>
                            setCalendarMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))
                          }
                          className="h-8 w-8 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center justify-center"
                        >
                          <ChevronLeft size={16} />
                        </button>
                        <div className="text-sm font-semibold text-slate-800">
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
                          className="h-8 w-8 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center justify-center"
                        >
                          <ChevronRight size={16} />
                        </button>
                      </div>
                      <div className="grid grid-cols-7 gap-1 mb-1">
                        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                          <div key={d} className="text-[11px] text-slate-500 text-center py-1">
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
                              className={`h-9 rounded-lg text-sm transition ${
                                isSelected
                                  ? 'bg-teal-600 text-white'
                                  : isAllowed
                                    ? 'text-slate-700 hover:bg-teal-50'
                                    : 'text-slate-300 cursor-not-allowed'
                              } ${!isCurrentMonth ? 'opacity-50' : ''}`}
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
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    New time <span className="text-rose-500">*</span>
                  </label>
                  <Select
                    value={time}
                    onChange={setTime}
                    options={TIME_OPTIONS}
                    placeholder="Select"
                    buttonClassName="w-full"
                  />
                </div>
              </div>
              <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
                <button
                  type="button"
                  onClick={handleUpdateBooking}
                  disabled={loading || !date || !time}
                  className="px-8 py-3 text-white rounded-xl font-bold shadow-lg hover:shadow-xl transition disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{ background: FOREST }}
                >
                  {loading && !confirmCancel ? 'Updating…' : 'Update appointment'}
                </button>
                <button
                  type="button"
                  onClick={() => router.push('/dashboard')}
                  className="px-8 py-3 rounded-xl font-bold border-2 transition"
                  style={{ borderColor: FOREST, color: FOREST, background: 'white' }}
                >
                  Back to dashboard
                </button>
              </div>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-200">
              <p className="text-sm font-semibold text-slate-800 mb-2">Cancel appointment</p>
              <p className="text-xs text-slate-500 mb-4">
                This will cancel your scheduled home collection. You can book again later if needed.
              </p>
              {confirmCancel ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-4 space-y-3">
                  <p className="text-sm text-rose-800 font-medium">
                    Are you sure you want to cancel this appointment?
                  </p>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <button
                      type="button"
                      onClick={handleCancelBooking}
                      disabled={loading}
                      className="px-6 py-2.5 rounded-xl text-white font-semibold bg-rose-600 hover:bg-rose-700 transition disabled:opacity-40"
                    >
                      {loading ? 'Cancelling…' : 'Yes, cancel appointment'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(false)}
                      disabled={loading}
                      className="px-6 py-2.5 rounded-xl font-semibold border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 transition disabled:opacity-40"
                    >
                      Keep appointment
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMessage('');
                    setConfirmCancel(true);
                  }}
                  disabled={loading}
                  className="px-6 py-2.5 rounded-xl font-semibold border border-rose-200 text-rose-700 bg-white hover:bg-rose-50 transition disabled:opacity-40"
                >
                  Cancel appointment
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ background: DASHBOARD_PAPER }}>
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />
      <Header currentPage="dashboard" showLogin={false} />
      <div className="container mx-auto px-4 sm:px-6 pt-24 md:pt-28 pb-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
        <div
          className="rounded-3xl shadow-xl p-6 md:p-10 w-full max-w-[940px]"
          style={{ background: DASHBOARD_CARD, border: `1px solid ${DASHBOARD_RULE}` }}
        >
          <div className="mb-6 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => router.push(backHref)}
              className="text-sm font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1.5 relative z-10"
            >
              <span aria-hidden>←</span> {backLabel}
            </button>
            <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold" style={{ borderColor: '#cfe0d6', background: '#edf7f2', color: FOREST }}>
              <ShieldCheck size={14} />
              Secure flow
            </div>
          </div>
          <div className="text-center max-w-2xl mx-auto">
            <h1 className="text-2xl md:text-3xl font-bold text-slate-900">
              Do you have a blood report?
            </h1>
            <p className="text-slate-600 mt-2">
              This helps our doctor validate markers and finalize your plan.
            </p>
          </div>

          {errorMessage ? (
            <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-700 text-sm max-w-2xl mx-auto">
              {errorMessage}
            </div>
          ) : null}

          {mode === 'choose' ? (
            <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
              <button
                type="button"
                onClick={() => {
                  setMode('upload');
                  router.replace('/funnel/blood-report/upload');
                }}
                className="group relative bg-white p-7 rounded-2xl shadow-md hover:shadow-xl transition-all border-2 border-slate-200 text-left"
                style={{ borderColor: DASHBOARD_RULE }}
              >
                <div className="absolute top-3 right-3 text-[11px] font-semibold text-red-600">
                  Mandatory blood work required
                </div>
                <div className="mb-4 h-12 w-12 rounded-2xl flex items-center justify-center group-hover:scale-105 transition" style={{ background: '#edf7f2', color: FOREST }}>
                  <CloudUpload size={24} />
                </div>
                <div className="font-bold text-xl text-slate-900 mb-2">
                  Upload existing report
                </div>
                <div className="text-slate-600 text-sm">
                  Upload a PDF/photo of your recent blood report.
                </div>
                <div className="mt-3 text-xs text-slate-600 leading-relaxed">
                  CBC, HbA1c, fasting glucose, lipid profile, liver function (LFT),
                  kidney function (KFT), TSH, Vitamin D, Vitamin B12, hs-CRP, and ferritin.
                </div>
                <div className="mt-4 text-xs font-medium text-slate-500">
                  Faster processing if you already have lab results
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('schedule');
                  router.replace('/funnel/blood-work-booking');
                }}
                className="group bg-white p-7 rounded-2xl shadow-md hover:shadow-xl transition-all border-2 border-slate-200 text-left"
                style={{ borderColor: DASHBOARD_RULE }}
              >
                <div className="mb-4 h-12 w-12 rounded-2xl flex items-center justify-center group-hover:scale-105 transition" style={{ background: '#edf7f2', color: FOREST }}>
                  <FlaskConical size={24} />
                </div>
                <div className="font-bold text-xl text-slate-900 mb-2">
                  I don’t have a report
                </div>
                <div className="text-slate-600 text-sm">
                  Request a Thyrocare home blood test pickup.
                </div>
                <div className="mt-4 inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold" style={{ background: '#edf7f2', borderColor: '#cfe0d6', color: FOREST }}>
                  Thyrocare fee: ₹{thyrocarePriceInr}
                </div>
              </button>
            </div>
          ) : null}

          {mode === 'upload' ? (
            <div className="mt-8 max-w-3xl mx-auto">
              <div className="flex items-center justify-between mb-4 relative z-10">
                <button
                  type="button"
                  onClick={() => {
                    setMode('choose');
                    router.replace('/funnel/blood-report');
                  }}
                  className="text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  ← Back
                </button>
              </div>

              <div className="border-2 border-dashed border-slate-300 rounded-2xl p-10 text-center hover:bg-slate-50 transition-colors relative bg-white">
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
                  onClick={() => {
                    setMode('choose');
                    router.replace('/funnel/blood-report');
                  }}
                  className="text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  ← Back
                </button>
                <div className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold" style={{ borderColor: '#cfe0d6', background: '#edf7f2', color: FOREST }}>
                  <Calendar size={14} />
                  Step 2 of 2
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4 text-slate-700 text-sm">
                We’ll try to get your preferred appointment time. If it’s not
                available, we’ll update you to reschedule with available slots.
              </div>
              <div className="mt-4 rounded-2xl border px-5 py-4 text-sm" style={{ borderColor: '#cfe0d6', background: '#edf7f2' }}>
                <p className="font-semibold" style={{ color: FOREST }}>Thyrocare home collection: ₹{thyrocarePriceInr}</p>
                {promoDiscountInr > 0 ? (
                  <p className="mt-1" style={{ color: FOREST }}>
                    Promo {appliedPromoCode}: -₹{promoDiscountInr} · You pay ₹{payableThyrocarePriceInr}
                  </p>
                ) : null}
                <p className="mt-2" style={{ color: '#2f5f47' }}>
                  <span className="font-semibold">Pay now</span> — confirm your slot instantly via Razorpay.
                  <br />
                  <span className="font-semibold">Pay at collection</span> — book your slot now and pay the phlebotomist directly when they arrive.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 mt-6">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Promo code (optional)
                  </label>
                  <div className="flex gap-2">
                    <input
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                      placeholder="Enter promo code"
                      className="flex-1 rounded-xl border border-slate-200 px-4 py-3 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={applyPromoCode}
                      disabled={promoApplying}
                      className="rounded-xl px-4 py-3 bg-slate-800 text-white text-sm font-semibold disabled:opacity-60"
                    >
                      {promoApplying ? 'Applying…' : 'Apply'}
                    </button>
                  </div>
                </div>
                <div className="relative">
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Preferred date <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setCalendarOpen((v) => !v)}
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-400 text-left flex items-center justify-between"
                  >
                    <span className={date ? 'text-slate-900' : 'text-slate-400'}>
                      {selectedDateObj ? formatDateLabel(selectedDateObj) : 'Select date'}
                    </span>
                    <Calendar size={16} className="text-slate-500" />
                  </button>
                  {calendarOpen ? (
                    <div className="absolute z-20 mt-2 w-full sm:w-[320px] rounded-2xl border border-slate-200 bg-white shadow-xl p-3">
                      <div className="flex items-center justify-between mb-2">
                        <button
                          type="button"
                          onClick={() =>
                            setCalendarMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))
                          }
                          className="h-8 w-8 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center justify-center"
                        >
                          <ChevronLeft size={16} />
                        </button>
                        <div className="text-sm font-semibold text-slate-800">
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
                          className="h-8 w-8 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center justify-center"
                        >
                          <ChevronRight size={16} />
                        </button>
                      </div>
                      <div className="grid grid-cols-7 gap-1 mb-1">
                        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                          <div key={d} className="text-[11px] text-slate-500 text-center py-1">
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
                              className={`h-9 rounded-lg text-sm transition ${
                                isSelected
                                  ? 'bg-teal-600 text-white'
                                  : isAllowed
                                    ? 'text-slate-700 hover:bg-teal-50'
                                    : 'text-slate-300 cursor-not-allowed'
                              } ${!isCurrentMonth ? 'opacity-50' : ''}`}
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
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Preferred time <span className="text-rose-500">*</span>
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
                    Main address <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    value={mainAddress}
                    onChange={(e) => setMainAddress(e.target.value)}
                    placeholder="House/flat no., street, landmark"
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Pincode <span className="text-rose-500">*</span>
                  </label>
                  <input
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    inputMode="numeric"
                    placeholder="e.g. 400001"
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                  {pincodeLookupStatus === 'loading' && (
                    <p className="text-xs text-slate-400 mt-1">Looking up city/state…</p>
                  )}
                  {pincodeLookupStatus === 'error' && (
                    <p className="text-xs text-amber-600 mt-1">Couldn&apos;t find this pincode — enter city/state manually.</p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    City <span className="text-rose-500">*</span>
                  </label>
                  <input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="City"
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    State <span className="text-rose-500">*</span>
                  </label>
                  <input
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    placeholder="State"
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>
                <div className="sm:col-span-2 flex flex-col sm:flex-row gap-3 justify-center pt-2">
                  <button
                    onClick={handleSchedule}
                    disabled={loading || !date || !time || !addressComplete}
                    className="flex-1 sm:flex-none sm:w-auto px-8 py-3 text-white rounded-xl font-bold shadow-lg hover:shadow-xl transition disabled:opacity-40 disabled:cursor-not-allowed"
                    style={{ background: FOREST }}
                  >
                    {loading ? 'Processing…' : `Pay ₹${payableThyrocarePriceInr} & Book`}
                  </button>
                  <button
                    type="button"
                    onClick={handlePostpaidBooking}
                    disabled={loading || !date || !time || !addressComplete}
                    className="flex-1 sm:flex-none sm:w-auto px-8 py-3 rounded-xl font-bold border-2 transition disabled:opacity-40 disabled:cursor-not-allowed"
                    style={{ borderColor: FOREST, color: FOREST, background: 'white' }}
                  >
                    {loading ? 'Processing…' : 'Book — Pay at Sample Collection'}
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {mode === 'success' ? (
            <div className="mt-8 max-w-3xl mx-auto text-center rounded-3xl border p-8 md:p-10" style={{ borderColor: '#cfe0d6', background: '#edf7f2' }}>
              <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-8 h-8 text-emerald-600" />
              </div>
              <h2 className="text-xl md:text-2xl font-bold text-slate-900">
                Thanks for submitting!
              </h2>
              <p className="text-slate-600 mt-3 max-w-md mx-auto">
                {paymentDone
                  ? `Payment received and your Thyrocare booking is confirmed for ${date} (${time}).`
                  : (
                    <>
                      Our doctor will analyze your report and get back to you within{' '}
                      <span className="font-semibold text-slate-800">12 hours</span>.
                    </>
                  )}
              </p>
              <p className="text-sm text-slate-500 mt-2">
                We&apos;ll notify you via WhatsApp once your personalized plan is ready.
              </p>
              <div className="mt-7 flex justify-center">
                <button
                  onClick={() => router.push(successCtaHref)}
                  className="px-10 py-3 text-white rounded-xl font-bold shadow-lg hover:shadow-xl transition"
                  style={{ background: FOREST }}
                >
                  {successCtaLabel}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

const FUNNEL_BLOOD_REPORT_FALLBACK = (
  <div className="min-h-screen flex flex-col" style={{ background: DASHBOARD_PAPER }}>
    <Header currentPage="dashboard" showLogin={false} />
    <div className="flex-1 flex items-center justify-center pt-24">
      <div className="w-10 h-10 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
    </div>
  </div>
);

/** Shared by /funnel/blood-report, /funnel/blood-report/upload, and /funnel/blood-work-booking. */
export function FunnelBloodReportPageForMode({ forcedInitialMode }: { forcedInitialMode?: Mode }) {
  return (
    <Suspense fallback={FUNNEL_BLOOD_REPORT_FALLBACK}>
      <FunnelBloodReportContent forcedInitialMode={forcedInitialMode} />
    </Suspense>
  );
}

export default function FunnelBloodReportPage() {
  return <FunnelBloodReportPageForMode />;
}


'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Script from 'next/script';
import { useRouter } from 'next/navigation';
import {
    ArrowRight,
    CalendarDays,
    Check,
    CircleAlert,
    LayoutDashboard,
    Loader2,
    Mail,
    MessageCircle,
    Upload,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { loadRazorpayCheckout } from '@/lib/payment/loadRazorpayCheckout';
import UveraaLogo from '@/components/UveraaLogo';
import { PLAN_BLOOD_PRICE_INR, PLAN_PACKAGE_PRICE_INR, formatInr } from '@/lib/plan/pricing';
import { REQUIRED_MARKER_GROUPS } from '@/lib/blood-report/requiredMarkers';
import { RAZORPAY_METHOD_DISPLAY } from '@/lib/payment/checkoutDisplay';
import { earliestBloodTestDateKey, isBloodTestDateBlocked } from '@/lib/time/ist';
import { QuizFlow } from '@/app/quiz/page';

type MissingMarker = { key: string; label: string };

type BloodStep = {
    status:
        | 'not_paid'
        | 'awaiting_schedule'
        | 'awaiting_upload'
        | 'checking'
        | 'markers_missing'
        | 'unreadable'
        | 'needs_confirmation'
        | 'report_accepted'
        | 'scheduled';
    ready: boolean;
    /** Every report they have uploaded, oldest first. */
    uploads: Array<{ id: string; uploadedAt: string; filename: string | null }>;
    /** False while reports are taken as uploaded rather than checked by the automated reader. */
    markerCheckEnabled: boolean;
    paid: boolean;
    /** What was actually charged, so a fully-discounted order does not read as ₹2,000. */
    amountPaid?: number;
    bloodOption: 'thyrocare' | 'upload' | null;
    collectionWindow: string | null;
    missing: MissingMarker[];
    markersRead: number;
    collectionPaid: boolean;
    topUpAmount: number;
    canRetryRead: boolean;
    nameOnReport: string | null;
    nameMatch: 'match' | 'mismatch' | 'unknown';
    reportDate: string | null;
    reportAgeDays: number | null;
    stale: boolean;
    staleAfterDays: number;
    /** Set once they have finished the second half of the questionnaire. */
    questionnaireComplete: boolean;
    /** Set once a doctor has released their plan, which is when the dashboard opens. */
    planReleased: boolean;
    report: {
        id: string;
        reportType: string;
        status: string;
        requestedDate: string | null;
        requestedTime: string | null;
        collectionAddress: string | null;
    } | null;
};

const SLOTS = [
    { label: '7–9 AM', value: '07:00 AM - 09:00 AM' },
    { label: '9–11 AM', value: '09:00 AM - 11:00 AM' },
] as const;

/** "12 March 2026" reads better on a page than 2026-03-12. */
function formatReportDate(value: string | null): string | null {
    if (!value) return null;
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
    });
}

function describeAge(days: number | null): string | null {
    if (days === null) return null;
    if (days < 60) return `${days} days old`;
    const months = Math.round(days / 30);
    if (months < 12) return `about ${months} months old`;
    const years = Math.round(months / 12);
    return `about ${years} year${years > 1 ? 's' : ''} old`;
}

function firstNameFrom(name?: string | null): string {
    const part = (name || '').trim().split(/\s+/)[0];
    return part || 'there';
}

/** Collection cannot be booked for today, and tomorrow closes at 8 PM IST. */
function earliestCollectionDate(): string {
    return earliestBloodTestDateKey();
}

export default function PlanThankYou() {
    const router = useRouter();
    const { user, loading: authLoading } = useAuth();
    const [step, setStep] = useState<BloodStep | null>(null);
    const [loadError, setLoadError] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const fileRef = useRef<HTMLInputElement | null>(null);

    const [address, setAddress] = useState('');
    const [city, setCity] = useState('');
    const [state, setState] = useState('');
    const [pincode, setPincode] = useState('');
    const [date, setDate] = useState(earliestCollectionDate());
    const [slot, setSlot] = useState<string>(SLOTS[0].value);
    /** The address form stays folded away until they say they want to book. */
    const [schedulerOpen, setSchedulerOpen] = useState(false);
    const [rescheduleOpen, setRescheduleOpen] = useState(false);

    // The plan page already asked for an address; start from it. Everything stays editable, and
    // anything typed before it arrives is kept.
    useEffect(() => {
        if (!user) return;
        let cancelled = false;
        fetch('/api/plan/profile')
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                if (cancelled || !data) return;
                setAddress((prev) => prev || data.address || '');
                setCity((prev) => prev || data.city || '');
                setState((prev) => prev || data.state || '');
                setPincode((prev) => prev || data.pincode || '');
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [user]);

    // City and state are required, so fill them from the pincode rather than make people type
    // what the postal lookup already knows. Anything they typed themselves is left alone.
    useEffect(() => {
        if (!/^\d{6}$/.test(pincode)) return;
        let cancelled = false;
        fetch(`/api/pincode/${pincode}`)
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                if (cancelled || !data) return;
                if (data.city) setCity((prev) => prev || data.city);
                if (data.state) setState((prev) => prev || data.state);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [pincode]);

    const loadStep = useCallback(async () => {
        try {
            const res = await fetch('/api/plan/blood-step');
            if (!res.ok) {
                setLoadError(true);
                return null;
            }
            const data: BloodStep = await res.json();
            setStep(data);
            return data;
        } catch {
            setLoadError(true);
            return null;
        }
    }, []);

    useEffect(() => {
        if (authLoading) return;
        if (!user) {
            router.replace('/plan');
            return;
        }
        void loadStep();
    }, [authLoading, user, router, loadStep]);

    // They already picked a window on the plan page; start there rather than asking twice.
    useEffect(() => {
        const chosen = step?.collectionWindow;
        if (!chosen) return;
        const match = SLOTS.find((s) => s.label === chosen || s.value === chosen);
        if (match) setSlot(match.value);
    }, [step?.collectionWindow]);

    // Reading a report takes a few seconds, so keep checking while it is in flight.
    useEffect(() => {
        if (step?.status !== 'checking') return;
        const timer = window.setInterval(() => void loadStep(), 4000);
        return () => window.clearInterval(timer);
    }, [step?.status, loadStep]);

    const firstName = firstNameFrom(user?.name);

    const handleUpload = async (file: File): Promise<boolean> => {
        setBusy(true);
        setMessage(null);
        try {
            const body = new FormData();
            body.append('file', file);
            const res = await fetch('/api/plan/blood-step/upload', { method: 'POST', body });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setMessage(data?.error || 'That upload did not go through. Please try again.');
                return false;
            }
            if (data?.step) setStep(data.step as BloodStep);
            else await loadStep();
            return true;
        } catch {
            setMessage('That upload did not go through. Please try again.');
            return false;
        } finally {
            setBusy(false);
            if (fileRef.current) fileRef.current.value = '';
        }
    };

    /** Several reports at once: sent one after another so each is its own record. */
    const handleUploadAll = async (files: File[]) => {
        for (const file of files) {
            // A failed file stops the run so its message is not overwritten by the next success.
            const ok = await handleUpload(file);
            if (!ok) break;
        }
    };

    const handleReschedule = async () => {
        if (!date || date < earliestCollectionDate() || isBloodTestDateBlocked(date)) {
            setMessage('Home collection for tomorrow closes at 8:00 PM. Please choose a later date.');
            setDate(earliestCollectionDate());
            return;
        }
        setBusy(true);
        setMessage(null);
        try {
            const res = await fetch('/api/booking/update', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ date, time: slot }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setMessage(data?.error || 'We could not move that slot. Please try again.');
                return;
            }
            setRescheduleOpen(false);
            setMessage(data?.message || 'Your collection has been rescheduled.');
            await loadStep();
        } catch {
            setMessage('We could not move that slot. Please try again.');
        } finally {
            setBusy(false);
        }
    };

    const handleRecheck = async () => {
        setBusy(true);
        setMessage(null);
        try {
            const res = await fetch('/api/plan/blood-step/recheck', { method: 'POST' });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setMessage(data?.error || 'We could not read that report again.');
                return;
            }
            if (data?.step) setStep(data.step as BloodStep);
            else await loadStep();
        } catch {
            setMessage('We could not read that report again.');
        } finally {
            setBusy(false);
        }
    };

    const handleConfirm = async () => {
        setBusy(true);
        setMessage(null);
        try {
            const res = await fetch('/api/plan/blood-step/confirm', { method: 'POST' });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setMessage(data?.error || 'We could not record that. Please try again.');
                return;
            }
            if (data?.step) setStep(data.step as BloodStep);
            else await loadStep();
        } catch {
            setMessage('We could not record that. Please try again.');
        } finally {
            setBusy(false);
        }
    };

    const handleSchedule = async () => {
        if (!address.trim()) {
            setMessage('Please add your full address.');
            return;
        }
        if (!city.trim()) {
            setMessage('Please add your city.');
            return;
        }
        if (!state.trim()) {
            setMessage('Please add your state.');
            return;
        }
        if (!/^\d{6}$/.test(pincode.trim())) {
            setMessage('Please add a valid 6-digit pincode.');
            return;
        }
        if (!date || date < earliestCollectionDate() || isBloodTestDateBlocked(date)) {
            setMessage('Home collection for tomorrow closes at 8:00 PM. Please choose a later date.');
            setDate(earliestCollectionDate());
            return;
        }
        setBusy(true);
        setMessage(null);
        try {
            const res = await fetch('/api/plan/blood-step/schedule', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    address: address.trim(),
                    city: city.trim(),
                    state: state.trim(),
                    pincode: pincode.trim(),
                    date,
                    time: slot,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setMessage(data?.error || 'We could not book that slot. Please try again.');
                return;
            }
            if (data?.step) setStep(data.step as BloodStep);
            else await loadStep();
        } catch {
            setMessage('We could not book that slot. Please try again.');
        } finally {
            setBusy(false);
        }
    };

    const verifyTopUp = async (
        orderId: string,
        paymentId: string,
        isMock: boolean,
        signature?: string,
    ) => {
        const res = await fetch('/api/plan/blood-step/topup/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId, paymentId, signature, isMock }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            setMessage(data?.error || 'We could not confirm that payment.');
            return;
        }
        if (data?.step) setStep(data.step as BloodStep);
        else await loadStep();
    };

    const startTopUp = async () => {
        setBusy(true);
        setMessage(null);
        try {
            const res = await fetch('/api/plan/blood-step/topup/create-order', { method: 'POST' });
            const order = await res.json().catch(() => ({}));
            if (!res.ok) {
                setMessage(order?.error || 'We could not start that payment.');
                return;
            }
            if (order.isMock) {
                await verifyTopUp(order.orderId, 'mock_payment_id', true);
                return;
            }
            // Waits for the SDK rather than telling them to refresh: on mobile data people
            // reach this button before the script has finished arriving.
            let Razorpay;
            try {
                Razorpay = await loadRazorpayCheckout();
            } catch (err) {
                setMessage(err instanceof Error ? err.message : 'Payment could not load. Please try again.');
                return;
            }
            const rzp = new Razorpay({
                key: order.key,
                amount: Math.round(order.amount * 100),
                currency: order.currency,
                name: 'Uveraa',
                description: 'Thyrocare home collection',
                order_id: order.orderId,
                prefill: { name: user?.name || '', contact: user?.phoneNumber || '' },
                theme: { color: '#1e4a30' },
                config: RAZORPAY_METHOD_DISPLAY,
                handler: (response: {
                    razorpay_payment_id: string;
                    razorpay_signature: string;
                }) => {
                    void verifyTopUp(
                        order.orderId,
                        response.razorpay_payment_id,
                        false,
                        response.razorpay_signature,
                    );
                },
                modal: { ondismiss: () => setBusy(false) },
            });
            rzp.open();
        } catch {
            setMessage('We could not start that payment.');
        } finally {
            setBusy(false);
        }
    };

    const paidThyrocare = step?.bloodOption === 'thyrocare';
    const paidToday =
        typeof step?.amountPaid === 'number'
            ? step.amountPaid
            : PLAN_PACKAGE_PRICE_INR + (paidThyrocare ? PLAN_BLOOD_PRICE_INR : 0);

    /** The four steps differ by scenario: one starts at a home visit, the other at a report check. */
    const nextSteps = paidThyrocare
        ? [
              { title: 'Home collection', body: 'A Thyrocare phlebotomist visits in your chosen slot.' },
              { title: 'Results in 24–48 hours', body: 'Your markers appear in your dashboard.' },
              { title: 'Clinical review', body: 'A doctor and nutritionist set each dose for you.' },
              { title: 'Your kit ships', body: 'Labelled daily sachets, packed for one month.' },
          ]
        : [
              { title: 'Report check', body: 'We read your report and check it carries every marker we dose on.' },
              { title: 'Clinical review', body: 'A doctor and nutritionist read your markers and set each dose.' },
              { title: 'Your kit is made', body: 'Labelled daily sachets, packed for one month.' },
              { title: 'Delivered', body: 'Tracking arrives on WhatsApp and email.' },
          ];

    const scheduleForm = (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2 block">
                <span className="text-[13px] font-medium text-ink">Full address <span className="text-blood">*</span></span>
                <textarea
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    rows={2}
                    placeholder="Flat, building, street, landmark"
                    className="mt-1.5 w-full rounded-xl border border-hairline bg-paper px-3 py-2.5 text-[14px] text-ink outline-none focus:border-clinical"
                />
            </label>
            <label className="block">
                <span className="text-[13px] font-medium text-ink">City <span className="text-blood">*</span></span>
                <input
                    value={city}
                    required
                    autoComplete="address-level2"
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-hairline bg-paper px-3 py-2.5 text-[14px] text-ink outline-none focus:border-clinical"
                />
            </label>
            <label className="block">
                <span className="text-[13px] font-medium text-ink">State <span className="text-blood">*</span></span>
                <input
                    value={state}
                    required
                    autoComplete="address-level1"
                    onChange={(e) => setState(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-hairline bg-paper px-3 py-2.5 text-[14px] text-ink outline-none focus:border-clinical"
                />
            </label>
            <label className="block">
                <span className="text-[13px] font-medium text-ink">Pincode <span className="text-blood">*</span></span>
                <input
                    value={pincode}
                    required
                    maxLength={6}
                    autoComplete="postal-code"
                    onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    inputMode="numeric"
                    className="mt-1.5 w-full rounded-xl border border-hairline bg-paper px-3 py-2.5 text-[14px] text-ink outline-none focus:border-clinical"
                />
            </label>
            <label className="block">
                <span className="text-[13px] font-medium text-ink">Date</span>
                <input
                    type="date"
                    value={date}
                    min={earliestCollectionDate()}
                    onChange={(e) => setDate(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-hairline bg-paper px-3 py-2.5 text-[14px] text-ink outline-none focus:border-clinical"
                />
            </label>
            <div className="sm:col-span-2">
                <span className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
                    <CalendarDays className="size-3.5" />
                    Preferred window
                </span>
                <div className="mt-2 grid grid-cols-2 gap-2">
                    {SLOTS.map((s) => (
                        <button
                            key={s.value}
                            type="button"
                            aria-pressed={slot === s.value}
                            onClick={() => setSlot(s.value)}
                            className={
                                slot === s.value
                                    ? 'rounded-lg bg-clinical px-3 py-2.5 text-[13px] text-clinical-foreground'
                                    : 'rounded-lg border border-hairline bg-paper px-3 py-2.5 text-[13px] text-ink-2'
                            }
                        >
                            {s.label}
                        </button>
                    ))}
                </div>
            </div>
            <button
                type="button"
                onClick={handleSchedule}
                disabled={busy}
                className="sm:col-span-2 mt-1 inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-4 text-[16px] font-medium text-primary-foreground disabled:opacity-50"
            >
                {busy ? 'Booking…' : 'Confirm my slot'}
                <ArrowRight className="size-4" />
            </button>
        </div>
    );

    return (
        <div className="plan-v2 min-h-screen bg-paper">
            {/* afterInteractive, not lazyOnload — see loadRazorpayCheckout. */}
            <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />

            <header className="border-b border-hairline">
                <div className="mx-auto grid max-w-[1120px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-3.5">
                    <Link href="/">
                        <UveraaLogo size={26} />
                    </Link>
                    {step?.planReleased && (
                        <Link
                            href="/dashboard"
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-hairline px-3.5 py-2 text-[12.5px] text-ink"
                        >
                            <LayoutDashboard className="size-3.5" />
                            Dashboard
                        </Link>
                    )}
                </div>
            </header>

            <main className="mx-auto max-w-[760px] px-5 pb-28 pt-7 sm:pt-10">
                {loadError ? (
                    <div className="rounded-3xl border border-hairline bg-cream p-6 text-[14px] text-ink-2">
                        We could not load your order just now. Please refresh the page.
                    </div>
                ) : !step ? (
                    <div className="flex items-center gap-2 rounded-3xl border border-hairline bg-cream p-6 text-[14px] text-ink-2">
                        <Loader2 className="size-4 animate-spin" />
                        Loading your order…
                    </div>
                ) : step.status === 'not_paid' ? (
                    <section className="rounded-3xl border border-hairline bg-cream p-6 sm:p-8">
                        <h1 className="text-[26px] leading-tight sm:text-[32px]">
                            We cannot find a payment on your account
                        </h1>
                        <p className="mt-3 text-[14.5px] leading-relaxed text-ink-2">
                            If you just paid, give it a moment and refresh. Otherwise you can pick up
                            where you left off.
                        </p>
                        <Link
                            href="/plan"
                            className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3.5 text-[15px] font-medium text-primary-foreground"
                        >
                            Back to your plan
                            <ArrowRight className="size-4" />
                        </Link>
                    </section>
                ) : (
                    <>
                        {/* What they paid for */}
                        <section className="rounded-3xl border border-hairline bg-cream p-6 sm:p-8">
                            <p className="inline-flex items-center gap-2 rounded-full bg-paper px-3 py-1.5 text-[12px] text-ink-2">
                                <Check className="size-3.5 text-clinical" />
                                Payment received
                            </p>
                            <h1 className="mt-4 text-[28px] leading-tight sm:text-[38px]">
                                Thank you, {firstName}. Your package is confirmed.
                            </h1>
                            <p className="mt-3 text-[14.5px] leading-relaxed text-ink-2">
                                {paidThyrocare
                                    ? `You paid ${formatInr(paidToday)} for your Supplement Package + Blood Work. One step is left: book your home blood collection so your clinical team can set your doses.`
                                    : `You paid ${formatInr(paidToday)} for your Supplement Package. One step is left: your blood report has to clear our marker check before your clinical team can set your doses.`}
                            </p>
                            <dl className="mt-5 grid gap-3 sm:grid-cols-2">
                                <div className="rounded-2xl border border-hairline bg-paper px-4 py-3">
                                    <dt className="text-[11.5px] uppercase tracking-[0.08em] text-muted-foreground">
                                        Order
                                    </dt>
                                    <dd className="mt-1 text-[14.5px] text-ink">
                                        {paidThyrocare ? 'Package + home blood work' : 'Package + uploaded report'}
                                    </dd>
                                </div>
                                <div className="rounded-2xl border border-hairline bg-paper px-4 py-3">
                                    <dt className="text-[11.5px] uppercase tracking-[0.08em] text-muted-foreground">
                                        Paid today
                                    </dt>
                                    <dd className="lab mt-1 text-[14.5px] text-ink">{formatInr(paidToday)}</dd>
                                </div>
                            </dl>
                        </section>

                        {/* The one step left */}
                        <section
                            className={`mt-5 overflow-hidden rounded-3xl border-2 bg-paper ${
                                step.ready ? 'border-clinical/40' : 'border-primary/50'
                            }`}
                        >
                            <div className={`px-6 py-3 sm:px-8 ${step.ready ? 'bg-clinical/10' : 'bg-primary/10'}`}>
                                <p
                                    className={`inline-flex items-center gap-2 text-[12.5px] font-medium ${
                                        step.ready ? 'text-clinical' : 'text-primary'
                                    }`}
                                >
                                    {step.ready ? <Check className="size-3.5" /> : <CircleAlert className="size-3.5" />}
                                    {step.ready
                                        ? 'Your markers are on their way'
                                        : "Don't close this page yet — one step left"}
                                </p>
                            </div>

                            <div className="px-6 py-6 sm:px-8 sm:py-7">
                                {/* Collection paid for, slot not booked yet */}
                                {step.status === 'awaiting_schedule' && (
                                    <>
                                        <h2 className="text-[22px] leading-snug sm:text-[26px]">
                                            Schedule your blood collection
                                        </h2>
                                        <p className="mt-2.5 text-[14.5px] leading-relaxed text-ink-2">
                                            Pick a slot for your home visit. Nothing is made or shipped until your
                                            markers are in, so your package waits here until you book.
                                        </p>
                                        {schedulerOpen ? (
                                            scheduleForm
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => setSchedulerOpen(true)}
                                                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-4 text-[16px] font-medium text-primary-foreground sm:w-auto"
                                            >
                                                <CalendarDays className="size-4" />
                                                Schedule my blood work
                                            </button>
                                        )}
                                        <div className="mt-5 rounded-2xl border border-hairline bg-cream p-4">
                                            <p className="text-[12.5px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                                                Please read
                                            </p>
                                            <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">
                                                Slots fill quickly. If you don&apos;t book within 7 days, we&apos;ll
                                                follow up on WhatsApp and email, but your package can&apos;t be built
                                                until your sample is collected.
                                            </p>
                                        </div>
                                    </>
                                )}

                                {/* Their own report, not uploaded yet */}
                                {step.status === 'awaiting_upload' && (
                                    <>
                                        <h2 className="text-[22px] leading-snug sm:text-[26px]">
                                            Upload your blood report
                                        </h2>
                                        <p className="mt-2.5 text-[14.5px] leading-relaxed text-ink-2">
                                            {step.markerCheckEnabled
                                                ? `A PDF or a clear photo works. Your report should be from the last ${Math.round(
                                                      step.staleAfterDays / 30,
                                                  )} months and carry the markers we dose on. If one is missing or it is older, we'll ask for a newer report or offer home blood work for ${formatInr(
                                                      step.topUpAmount,
                                                  )}.`
                                                : 'A PDF or a clear photo works, and you can upload more than one report. A recent report is best. Our team will check what you upload and get back to you if anything is missing.'}
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => fileRef.current?.click()}
                                            disabled={busy}
                                            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-4 text-[16px] font-medium text-primary-foreground disabled:opacity-50 sm:w-auto"
                                        >
                                            {busy ? (
                                                <>
                                                    <Loader2 className="size-4 animate-spin" />
                                                    Reading your report…
                                                </>
                                            ) : (
                                                <>
                                                    <Upload className="size-4" />
                                                    Upload my report
                                                </>
                                            )}
                                        </button>

                                        {step.markerCheckEnabled && (
                                        <div className="mt-5 rounded-2xl border border-hairline bg-cream p-4">
                                            <p className="text-[12.5px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                                                We check your report for
                                            </p>
                                            <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                                                {REQUIRED_MARKER_GROUPS.map((group) => (
                                                    <li
                                                        key={group.key}
                                                        className="flex items-start gap-1.5 text-[13px] leading-snug text-ink-2"
                                                    >
                                                        <Check className="mt-0.5 size-3.5 shrink-0 text-clinical" />
                                                        {group.label}
                                                    </li>
                                                ))}
                                            </ul>
                                            {!step.collectionPaid && (
                                                <p className="mt-3 border-t border-hairline pt-3 text-[13px] leading-relaxed text-ink-2">
                                                    No recent report?{' '}
                                                    <button
                                                        type="button"
                                                        onClick={startTopUp}
                                                        disabled={busy}
                                                        className="font-medium text-primary-hover underline underline-offset-4 disabled:opacity-50"
                                                    >
                                                        Add home blood work for {formatInr(step.topUpAmount)}
                                                    </button>
                                                </p>
                                            )}
                                        </div>
                                        )}
                                        {!step.markerCheckEnabled && !step.collectionPaid && (
                                            <p className="mt-4 text-[13.5px] leading-relaxed text-ink-2">
                                                No recent report?{' '}
                                                <button
                                                    type="button"
                                                    onClick={startTopUp}
                                                    disabled={busy}
                                                    className="font-medium text-primary-hover underline underline-offset-4 disabled:opacity-50"
                                                >
                                                    Add home blood work for {formatInr(step.topUpAmount)}
                                                </button>
                                            </p>
                                        )}
                                    </>
                                )}

                                {/* Reading it */}
                                {step.status === 'checking' && (
                                    <div className="flex items-start gap-3">
                                        <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-clinical" />
                                        <div>
                                            <h2 className="text-[22px] leading-snug">Reading your report</h2>
                                            <p className="mt-2 text-[14px] text-ink-2">
                                                This takes a minute or two. You can stay on this page.
                                            </p>
                                        </div>
                                    </div>
                                )}

                                {/* Read, and short */}
                                {(step.status === 'markers_missing' || step.status === 'unreadable') && (
                                    <>
                                        <h2 className="text-[22px] leading-snug sm:text-[26px]">
                                            {step.status === 'unreadable'
                                                ? 'We could not read that file'
                                                : 'Your report is missing a few panels'}
                                        </h2>
                                        {step.status === 'markers_missing' ? (
                                            <>
                                                <p className="mt-2.5 text-[14.5px] leading-relaxed text-ink-2">
                                                    We read {step.markersRead} markers from your report. These are the
                                                    ones your plan needs that we could not find. We have emailed you
                                                    this list too.
                                                </p>
                                                <ul className="mt-4 grid gap-1.5 sm:grid-cols-2">
                                                    {step.missing.map((m) => (
                                                        <li
                                                            key={m.key}
                                                            className="rounded-lg bg-cream px-3 py-2 text-[13px] text-ink"
                                                        >
                                                            {m.label}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </>
                                        ) : (
                                            <p className="mt-2.5 text-[14.5px] leading-relaxed text-ink-2">
                                                {step.canRetryRead
                                                    ? 'Your file is saved, we just did not get through reading it. Try that again, upload a clearer copy, or book home blood work instead.'
                                                    : 'Please upload it again as a clear PDF or photo, or book home blood work instead.'}
                                            </p>
                                        )}

                                        <div className="mt-5 flex flex-wrap items-center gap-3">
                                            {step.canRetryRead && (
                                                <button
                                                    type="button"
                                                    onClick={handleRecheck}
                                                    disabled={busy}
                                                    className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-3 text-[14px] font-medium text-cream disabled:opacity-50"
                                                >
                                                    {busy ? 'Reading…' : 'Read my report again'}
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => fileRef.current?.click()}
                                                disabled={busy}
                                                className="inline-flex items-center gap-2 rounded-full border border-hairline bg-paper px-5 py-3 text-[14px] font-medium text-ink disabled:opacity-50"
                                            >
                                                <Upload className="size-4" />
                                                Upload a different report
                                            </button>
                                            {!step.collectionPaid && (
                                                <button
                                                    type="button"
                                                    onClick={startTopUp}
                                                    disabled={busy}
                                                    className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-[14px] font-medium text-primary-foreground disabled:opacity-50"
                                                >
                                                    Pay {formatInr(step.topUpAmount)} for home collection
                                                    <ArrowRight className="size-4" />
                                                </button>
                                            )}
                                        </div>

                                        {/* Paid for collection after a short report: book the slot here. */}
                                        {step.collectionPaid && (
                                            <div className="mt-6 border-t border-hairline pt-5">
                                                <h3 className="text-[18px]">Book your home collection</h3>
                                                {schedulerOpen ? (
                                                    scheduleForm
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => setSchedulerOpen(true)}
                                                        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-4 text-[16px] font-medium text-primary-foreground sm:w-auto"
                                                    >
                                                        <CalendarDays className="size-4" />
                                                        Schedule my blood work
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </>
                                )}

                                {/* Read, usable, but old or in another name */}
                                {step.status === 'needs_confirmation' && (
                                    <>
                                        <h2 className="text-[22px] leading-snug sm:text-[26px]">
                                            Before we use this report
                                        </h2>
                                        <p className="mt-2.5 text-[14.5px] leading-relaxed text-ink-2">
                                            It has every panel your plan needs. Two things to check with you first.
                                        </p>
                                        <ul className="mt-4 grid gap-2">
                                            {step.stale && (
                                                <li className="rounded-xl bg-cream px-4 py-3 text-[13.5px] leading-relaxed text-ink-2">
                                                    <strong className="text-ink">
                                                        This report is {describeAge(step.reportAgeDays)}
                                                    </strong>
                                                    {formatReportDate(step.reportDate)
                                                        ? `, taken on ${formatReportDate(step.reportDate)}.`
                                                        : '.'}{' '}
                                                    Your markers move, so anything over{' '}
                                                    {Math.round(step.staleAfterDays / 30)} months may no longer
                                                    describe your body today.
                                                </li>
                                            )}
                                            {step.nameMatch === 'mismatch' && (
                                                <li className="rounded-xl bg-cream px-4 py-3 text-[13.5px] leading-relaxed text-ink-2">
                                                    <strong className="text-ink">
                                                        The name on it reads {step.nameOnReport}
                                                    </strong>
                                                    , which does not match your account name
                                                    {user?.name ? ` (${user.name})` : ''}. If the lab wrote your name
                                                    differently, carry on. If this is someone else&apos;s report,
                                                    please upload your own.
                                                </li>
                                            )}
                                        </ul>
                                        <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                                            For best results a recent blood report is recommended.
                                        </p>
                                        <div className="mt-5 flex flex-wrap items-center gap-3">
                                            <button
                                                type="button"
                                                onClick={handleConfirm}
                                                disabled={busy}
                                                className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-[14px] font-medium text-primary-foreground disabled:opacity-50"
                                            >
                                                Use this report anyway
                                                <ArrowRight className="size-4" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => fileRef.current?.click()}
                                                disabled={busy}
                                                className="inline-flex items-center gap-2 rounded-full border border-hairline bg-paper px-5 py-3 text-[14px] font-medium text-ink disabled:opacity-50"
                                            >
                                                <Upload className="size-4" />
                                                Upload a different report
                                            </button>
                                            {!step.collectionPaid && (
                                                <button
                                                    type="button"
                                                    onClick={startTopUp}
                                                    disabled={busy}
                                                    className="text-[13.5px] font-medium text-primary-hover underline underline-offset-4 disabled:opacity-50"
                                                >
                                                    Book fresh blood work for {formatInr(step.topUpAmount)}
                                                </button>
                                            )}
                                        </div>
                                    </>
                                )}

                                {/* Done: markers are coming */}
                                {(step.status === 'report_accepted' || step.status === 'scheduled') && (
                                    <>
                                        <h2 className="text-[22px] leading-snug sm:text-[26px]">
                                            {step.planReleased
                                                ? 'Your plan is ready'
                                                : step.questionnaireComplete
                                                  ? 'Thank you — your analysis is underway'
                                                  : step.status === 'report_accepted'
                                                    ? step.markerCheckEnabled
                                                        ? 'Your report covers everything we need'
                                                        : 'Thanks for uploading your report'
                                                    : 'Your home collection is booked'}
                                        </h2>
                                        {step.status === 'report_accepted' && !step.markerCheckEnabled && (
                                            <p className="mt-2.5 text-[14.5px] leading-relaxed text-ink-2">
                                                Our team will check your report and get back to you if any blood
                                                markers are missing or insufficient.
                                            </p>
                                        )}
                                        {step.status === 'report_accepted' && step.markerCheckEnabled && step.reportDate && (
                                            <p className="mt-2.5 text-[14px] text-ink-2">
                                                Taken on {formatReportDate(step.reportDate)}
                                                {step.nameOnReport ? `, for ${step.nameOnReport}` : ''}.
                                            </p>
                                        )}
                                        {step.status === 'scheduled' && step.report?.requestedDate && (
                                            <p className="mt-2.5 text-[14px] text-ink-2">
                                                {step.report.requestedDate}
                                                {step.report.requestedTime ? `, ${step.report.requestedTime}` : ''}. We
                                                will confirm on WhatsApp.
                                            </p>
                                        )}

                                        {/* Reports they have uploaded, and room for more. */}
                                        {step.uploads.length > 0 && (
                                            <ul className="mt-4 grid gap-1.5">
                                                {step.uploads.map((u) => (
                                                    <li
                                                        key={u.id}
                                                        className="flex items-center gap-2 rounded-lg bg-cream px-3 py-2 text-[13px] text-ink"
                                                    >
                                                        <Check className="size-3.5 shrink-0 text-clinical" />
                                                        <span className="min-w-0 truncate">
                                                            {u.filename || 'Blood report'}
                                                        </span>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                        {!step.planReleased && (
                                            <button
                                                type="button"
                                                onClick={() => fileRef.current?.click()}
                                                disabled={busy}
                                                className="mt-4 inline-flex items-center gap-2 rounded-full border border-hairline bg-paper px-5 py-3 text-[14px] font-medium text-ink disabled:opacity-50"
                                            >
                                                {busy ? (
                                                    <Loader2 className="size-4 animate-spin" />
                                                ) : (
                                                    <Upload className="size-4" />
                                                )}
                                                {step.uploads.length > 0
                                                    ? 'Upload another report'
                                                    : 'Have a blood report already? Upload it'}
                                            </button>
                                        )}

                                        {/* A booked collection can be moved. */}
                                        {step.status === 'scheduled' && !step.planReleased && (
                                            <div className="mt-4">
                                                {rescheduleOpen ? (
                                                    <div className="rounded-2xl border border-hairline bg-cream p-4">
                                                        <p className="text-[13.5px] font-medium text-ink">
                                                            Pick a new date and window
                                                        </p>
                                                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                                            <label className="block">
                                                                <span className="text-[13px] font-medium text-ink">Date</span>
                                                                <input
                                                                    type="date"
                                                                    value={date}
                                                                    min={earliestCollectionDate()}
                                                                    onChange={(e) => setDate(e.target.value)}
                                                                    className="mt-1.5 w-full rounded-xl border border-hairline bg-paper px-3 py-2.5 text-[14px] text-ink outline-none focus:border-clinical"
                                                                />
                                                            </label>
                                                            <div>
                                                                <span className="text-[13px] font-medium text-ink">Window</span>
                                                                <div className="mt-1.5 grid grid-cols-2 gap-2">
                                                                    {SLOTS.map((sl) => (
                                                                        <button
                                                                            key={sl.value}
                                                                            type="button"
                                                                            aria-pressed={slot === sl.value}
                                                                            onClick={() => setSlot(sl.value)}
                                                                            className={
                                                                                slot === sl.value
                                                                                    ? 'rounded-lg bg-clinical px-3 py-2.5 text-[13px] text-clinical-foreground'
                                                                                    : 'rounded-lg border border-hairline bg-paper px-3 py-2.5 text-[13px] text-ink-2'
                                                                            }
                                                                        >
                                                                            {sl.label}
                                                                        </button>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="mt-4 flex flex-wrap items-center gap-3">
                                                            <button
                                                                type="button"
                                                                onClick={handleReschedule}
                                                                disabled={busy}
                                                                className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-[14px] font-medium text-primary-foreground disabled:opacity-50"
                                                            >
                                                                {busy ? 'Saving…' : 'Confirm new slot'}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setRescheduleOpen(false)}
                                                                className="text-[13.5px] font-medium text-ink-2 underline underline-offset-4"
                                                            >
                                                                Keep my current slot
                                                            </button>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setDate(step.report?.requestedDate || earliestCollectionDate());
                                                            setRescheduleOpen(true);
                                                        }}
                                                        className="inline-flex items-center gap-2 rounded-full border border-hairline bg-paper px-5 py-3 text-[14px] font-medium text-ink"
                                                    >
                                                        <CalendarDays className="size-4" />
                                                        Reschedule my collection
                                                    </button>
                                                )}
                                            </div>
                                        )}

                                        {step.planReleased && (
                                            <>
                                                <p className="mt-3 text-[14.5px] leading-relaxed text-ink-2">
                                                    Your doctor has signed off on your formulation. Open your
                                                    dashboard to see it and confirm where to send your kit.
                                                </p>
                                                <Link
                                                    href="/dashboard"
                                                    className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-4 text-[16px] font-medium text-primary-foreground sm:w-auto"
                                                >
                                                    Open my dashboard
                                                    <ArrowRight className="size-4" />
                                                </Link>
                                            </>
                                        )}
                                        {!step.planReleased && step.questionnaireComplete && (
                                            <p className="mt-3 text-[14.5px] leading-relaxed text-ink-2">
                                                Everything we need is in: your answers and your markers. A doctor
                                                and a nutritionist now read them together and set each dose. We
                                                will message you on WhatsApp the moment your plan is ready, so
                                                there is nothing to do here in the meantime.
                                            </p>
                                        )}
                                    </>
                                )}

                                {message && <p className="mt-4 text-[13.5px] text-blood">{message}</p>}
                            </div>
                        </section>

                        {step.questionnaireComplete ? (
                            <>
                                {/* What happens next */}
                                <section className="mt-5 rounded-3xl border border-hairline bg-paper p-6 sm:p-8">
                                    <h2 className="text-[20px] sm:text-[24px]">What happens next</h2>
                                    <ol className="mt-4 space-y-4">
                                        {nextSteps.map((s, i) => (
                                            <li key={s.title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3.5">
                                                <span className="lab grid size-8 shrink-0 place-items-center rounded-full border border-hairline bg-cream text-[12px]">
                                                    {String(i + 1).padStart(2, '0')}
                                                </span>
                                                <div className="min-w-0">
                                                    <p className="text-[15px] font-medium text-ink">{s.title}</p>
                                                    <p className="mt-0.5 text-[13.5px] leading-relaxed text-ink-2">{s.body}</p>
                                                </div>
                                            </li>
                                        ))}
                                    </ol>
                                </section>

                                <section className={`mt-5 grid gap-4 ${step.planReleased ? 'sm:grid-cols-2' : ''}`}>
                                    {step.planReleased && (
                                        <div className="rounded-3xl border border-hairline bg-cream p-6">
                                            <LayoutDashboard className="size-5 text-clinical" />
                                            <h2 className="mt-3 text-[18px]">Open your dashboard</h2>
                                            <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">
                                                Review your supplements, confirm your delivery address and track your kit.
                                            </p>
                                            <Link
                                                href="/dashboard"
                                                className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-ink/20 px-4 py-2.5 text-[13.5px] text-ink"
                                            >
                                                Open my dashboard
                                            </Link>
                                        </div>
                                    )}
                                    <div className="rounded-3xl border border-hairline bg-paper p-6">
                                        <Mail className="size-5 text-clinical" />
                                        <h2 className="mt-3 text-[18px]">We&apos;ve also sent everything to you</h2>
                                        <ul className="mt-2 space-y-2 text-[13.5px] leading-relaxed text-ink-2">
                                            {[
                                                'Order confirmation and next steps by email',
                                                'Reminders and updates on WhatsApp',
                                                'Your report and markers stay private to your clinical team',
                                            ].map((line) => (
                                                <li key={line} className="flex gap-2">
                                                    <Check className="mt-0.5 size-3.5 shrink-0 text-clinical" />
                                                    <span className="min-w-0">{line}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                </section>

                                <section className="mt-5 rounded-3xl border border-hairline bg-cream p-6 sm:p-8">
                                    <h2 className="text-[18px]">Questions? We&apos;re one message away.</h2>
                                    <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">
                                        Our care team answers on WhatsApp, 10 AM to 10 PM.
                                    </p>
                                    <a
                                        href="https://wa.me/919536199000"
                                        className="mt-4 inline-flex items-center gap-2 rounded-full border border-ink/20 px-4 py-2.5 text-[13.5px] text-ink"
                                    >
                                        <MessageCircle className="size-4" />
                                        Chat on WhatsApp
                                    </a>
                                </section>
                            </>
                        ) : (
                            /* First half only: the rest of the profile comes before any of the wrap-up, answered
                               right here under the confirmation rather than on a page of its own. */
                            <section id="complete-profile" className="mt-5 scroll-mt-6">
                                <div className="mb-4 px-1">
                                    <h2 className="text-[22px] leading-snug sm:text-[26px]">
                                        Answer a few more questions to complete your profile
                                    </h2>
                                    <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">
                                        It is the shorter half, and it decides the detail of your formulation. Your
                                        earlier answers are saved.
                                    </p>
                                </div>
                                {step.ready ? (
                                    <QuizFlow
                                        part={2}
                                        embedded
                                        onCompleted={() => {
                                            void loadStep().then(() =>
                                                window.scrollTo({ top: 0, behavior: 'smooth' }),
                                            );
                                        }}
                                    />
                                ) : (
                                    <p className="rounded-2xl bg-cream px-4 py-3 text-[13.5px] leading-relaxed text-ink-2">
                                        These open as soon as your blood work is arranged. Finish the step above
                                        first.
                                    </p>
                                )}
                            </section>
                        )}

                        <input
                            ref={fileRef}
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,.webp"
                            multiple
                            hidden
                            onChange={(e) => {
                                const files = Array.from(e.target.files ?? []);
                                if (files.length > 0) void handleUploadAll(files);
                            }}
                        />
                    </>
                )}
            </main>
        </div>
    );
}

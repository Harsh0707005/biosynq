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
    Loader2,
    Upload,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import UveraaLogo from '@/components/UveraaLogo';
import { formatInr } from '@/lib/plan/pricing';
import { RAZORPAY_METHOD_DISPLAY } from '@/lib/payment/checkoutDisplay';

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
    paid: boolean;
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

/** Collection cannot be booked for today, and tomorrow closes at 10 PM IST. */
function earliestCollectionDate(): string {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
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
            router.push('/plan');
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

    const handleUpload = async (file: File) => {
        setBusy(true);
        setMessage(null);
        try {
            const body = new FormData();
            body.append('file', file);
            const res = await fetch('/api/plan/blood-step/upload', { method: 'POST', body });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setMessage(data?.error || 'That upload did not go through. Please try again.');
                return;
            }
            if (data?.step) setStep(data.step as BloodStep);
            else await loadStep();
        } catch {
            setMessage('That upload did not go through. Please try again.');
        } finally {
            setBusy(false);
            if (fileRef.current) fileRef.current.value = '';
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
        if (!address.trim() || !pincode.trim()) {
            setMessage('Please add your address and pincode.');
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
            if (!window.Razorpay) {
                setMessage('Payment could not load. Please refresh and try again.');
                return;
            }
            const rzp = new window.Razorpay({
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

    return (
        <div className="plan-v2 min-h-screen bg-paper">
            <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />

            <header className="border-b border-hairline">
                <div className="mx-auto flex max-w-[760px] items-center px-6 py-4">
                    <Link href="/">
                        <UveraaLogo size={26} />
                    </Link>
                </div>
            </header>

            <main className="mx-auto max-w-[760px] px-6 pb-20 pt-10 sm:pt-14">
                <p className="eyebrow">Payment received</p>
                <h1 className="mt-3 text-[32px] leading-[1.1] sm:text-[44px]">
                    Thank you, {firstName}.
                </h1>
                <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-ink-2">
                    Your package is reserved. One step left before the rest of your questionnaire:
                    we need your blood markers, because they set every dose in your kit.
                </p>

                {loadError ? (
                    <div className="surface mt-8 p-5 text-[14px] text-ink-2">
                        We could not load your order just now. Please refresh the page.
                    </div>
                ) : !step ? (
                    <div className="surface mt-8 flex items-center gap-2 p-5 text-[14px] text-ink-2">
                        <Loader2 className="size-4 animate-spin" />
                        Loading your order…
                    </div>
                ) : (
                    <div className="mt-8">
                        {step.status === 'not_paid' && (
                            <div className="surface p-5 sm:p-6">
                                <h2 className="text-[19px]">We cannot find a payment on your account</h2>
                                <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
                                    If you just paid, give it a moment and refresh. Otherwise you can
                                    pick up where you left off.
                                </p>
                                <Link
                                    href="/plan"
                                    className="mt-4 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-[15px] font-medium text-primary-foreground"
                                >
                                    Back to your plan
                                    <ArrowRight className="size-4" />
                                </Link>
                            </div>
                        )}

                        {(step.status === 'awaiting_schedule' || step.status === 'markers_missing' ||
                            step.status === 'unreadable') && (
                            <>
                                {(step.status === 'markers_missing' || step.status === 'unreadable') && (
                                    <div className="rounded-2xl border border-blood/30 bg-blood/5 p-5 sm:p-6">
                                        <p className="flex items-center gap-2 text-[15px] font-medium text-blood">
                                            <CircleAlert className="size-4" />
                                            {step.status === 'unreadable'
                                                ? 'We could not read that file'
                                                : 'Your report is missing a few panels'}
                                        </p>
                                        {step.status === 'markers_missing' ? (
                                            <>
                                                <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">
                                                    We read {step.markersRead} markers from your report.
                                                    These are the ones your plan needs that we could not
                                                    find. We have emailed you this list too.
                                                </p>
                                                <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                                                    {step.missing.map((m) => (
                                                        <li
                                                            key={m.key}
                                                            className="rounded-lg bg-paper px-3 py-2 text-[13px] text-ink"
                                                        >
                                                            {m.label}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </>
                                        ) : (
                                            <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">
                                                {step.canRetryRead
                                                    ? 'Your file is saved, we just did not get through reading it. Try that again, upload a clearer copy, or book a home collection instead.'
                                                    : 'Please upload it again as a clear PDF or photo, or book a home collection instead.'}
                                            </p>
                                        )}

                                        <div className="mt-4 flex flex-wrap items-center gap-3">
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
                                    </div>
                                )}

                                {step.collectionPaid && (
                                    <div className="surface mt-5 p-5 sm:p-6">
                                        <p className="eyebrow">Home collection</p>
                                        <h2 className="mt-1 text-[22px]">Where should we collect your sample?</h2>
                                        <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">
                                            A Thyrocare phlebotomist comes to you. Fasting is not needed
                                            unless we tell you otherwise.
                                        </p>

                                        <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                            <label className="sm:col-span-2 block">
                                                <span className="text-[13px] font-medium text-ink">Full address</span>
                                                <textarea
                                                    value={address}
                                                    onChange={(e) => setAddress(e.target.value)}
                                                    rows={2}
                                                    placeholder="Flat, building, street, landmark"
                                                    className="mt-1.5 w-full rounded-xl border border-hairline bg-paper px-3 py-2.5 text-[14px] text-ink outline-none focus:border-clinical"
                                                />
                                            </label>
                                            <label className="block">
                                                <span className="text-[13px] font-medium text-ink">City</span>
                                                <input
                                                    value={city}
                                                    onChange={(e) => setCity(e.target.value)}
                                                    className="mt-1.5 w-full rounded-xl border border-hairline bg-paper px-3 py-2.5 text-[14px] text-ink outline-none focus:border-clinical"
                                                />
                                            </label>
                                            <label className="block">
                                                <span className="text-[13px] font-medium text-ink">State</span>
                                                <input
                                                    value={state}
                                                    onChange={(e) => setState(e.target.value)}
                                                    className="mt-1.5 w-full rounded-xl border border-hairline bg-paper px-3 py-2.5 text-[14px] text-ink outline-none focus:border-clinical"
                                                />
                                            </label>
                                            <label className="block">
                                                <span className="text-[13px] font-medium text-ink">Pincode</span>
                                                <input
                                                    value={pincode}
                                                    onChange={(e) =>
                                                        setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))
                                                    }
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
                                        </div>

                                        <button
                                            type="button"
                                            onClick={handleSchedule}
                                            disabled={busy}
                                            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-3.5 text-[15px] font-medium text-primary-foreground disabled:opacity-50 sm:w-auto"
                                        >
                                            {busy ? 'Booking…' : 'Book my collection'}
                                            <ArrowRight className="size-4" />
                                        </button>
                                    </div>
                                )}
                            </>
                        )}

                        {step.status === 'awaiting_upload' && (
                            <div className="surface p-5 sm:p-6">
                                <p className="eyebrow">Your blood work</p>
                                <h2 className="mt-1 text-[22px]">Upload your recent report</h2>
                                <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">
                                    A PDF or a clear photo works. We read it straight away and tell you
                                    if anything your plan needs is missing. We also check the name and
                                    date on it.
                                </p>
                                <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">
                                    For best results a recent blood report is recommended, taken within
                                    the last {Math.round(step.staleAfterDays / 30)} months.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => fileRef.current?.click()}
                                    disabled={busy}
                                    className="mt-4 inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3.5 text-[15px] font-medium text-primary-foreground disabled:opacity-50"
                                >
                                    {busy ? (
                                        <>
                                            <Loader2 className="size-4 animate-spin" />
                                            Reading your report…
                                        </>
                                    ) : (
                                        <>
                                            <Upload className="size-4" />
                                            Choose file
                                        </>
                                    )}
                                </button>
                                {!step.collectionPaid && (
                                    <p className="mt-4 border-t border-hairline pt-4 text-[13px] leading-relaxed text-ink-2">
                                        No recent report? Add a Thyrocare home collection for{' '}
                                        {formatInr(step.topUpAmount)}.{' '}
                                        <button
                                            type="button"
                                            onClick={startTopUp}
                                            disabled={busy}
                                            className="font-medium text-primary-hover underline underline-offset-4"
                                        >
                                            Pay and book
                                        </button>
                                    </p>
                                )}
                            </div>
                        )}

                        {step.status === 'needs_confirmation' && (
                            <div className="rounded-2xl border border-gold/40 bg-gold/10 p-5 sm:p-6">
                                <p className="flex items-center gap-2 text-[15px] font-medium text-ink">
                                    <CircleAlert className="size-4" />
                                    Before we use this report
                                </p>
                                <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">
                                    It has every panel your plan needs. Two things to check with you
                                    first.
                                </p>

                                <ul className="mt-3 grid gap-2">
                                    {step.stale && (
                                        <li className="rounded-xl bg-paper px-4 py-3 text-[13.5px] leading-relaxed text-ink-2">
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
                                        <li className="rounded-xl bg-paper px-4 py-3 text-[13.5px] leading-relaxed text-ink-2">
                                            <strong className="text-ink">
                                                The name on it reads {step.nameOnReport}
                                            </strong>
                                            , which does not match your account name
                                            {user?.name ? ` (${user.name})` : ''}. If the lab wrote your
                                            name differently, carry on. If this is someone else&apos;s
                                            report, please upload your own.
                                        </li>
                                    )}
                                </ul>

                                <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                                    For best results a recent blood report is recommended.
                                </p>

                                <div className="mt-4 flex flex-wrap items-center gap-3">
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
                            </div>
                        )}

                        {step.status === 'checking' && (
                            <div className="surface flex items-center gap-3 p-5 sm:p-6">
                                <Loader2 className="size-5 animate-spin text-clinical" />
                                <div>
                                    <h2 className="text-[19px]">Reading your report</h2>
                                    <p className="mt-1 text-[13.5px] text-ink-2">
                                        This takes a few seconds. You can stay on this page.
                                    </p>
                                </div>
                            </div>
                        )}

                        {(step.status === 'report_accepted' || step.status === 'scheduled') && (
                            <div className="surface p-5 sm:p-6">
                                <p className="flex items-center gap-2 text-[15px] font-medium text-clinical">
                                    <Check className="size-4" />
                                    {step.status === 'report_accepted'
                                        ? 'Your report covers everything we need'
                                        : 'Your home collection is booked'}
                                </p>
                                {step.status === 'report_accepted' && step.reportDate && (
                                    <p className="mt-2 text-[13.5px] text-ink-2">
                                        Taken on {formatReportDate(step.reportDate)}
                                        {step.nameOnReport ? `, for ${step.nameOnReport}` : ''}.
                                    </p>
                                )}
                                {step.status === 'scheduled' && step.report?.requestedDate && (
                                    <p className="mt-2 text-[13.5px] text-ink-2">
                                        {step.report.requestedDate}
                                        {step.report.requestedTime ? `, ${step.report.requestedTime}` : ''}
                                        . We will confirm on WhatsApp.
                                    </p>
                                )}
                                <p className="mt-3 text-[14px] leading-relaxed text-ink-2">
                                    Last step: the rest of your questionnaire. It is the shorter half,
                                    and it decides the detail of your formulation.
                                </p>
                                <Link
                                    href="/quiz?part=2"
                                    className="mt-4 inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3.5 text-[15px] font-medium text-primary-foreground"
                                >
                                    Continue my questionnaire
                                    <ArrowRight className="size-4" />
                                </Link>
                            </div>
                        )}

                        {message && (
                            <p className="mt-4 text-[13.5px] text-blood">{message}</p>
                        )}

                        <input
                            ref={fileRef}
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,.webp"
                            hidden
                            onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) void handleUpload(file);
                            }}
                        />

                        <p className="mt-6 text-[12.5px] leading-relaxed text-muted-foreground">
                            Your report is private to you and your clinical team. A doctor signs every
                            formulation before anything is filled.
                        </p>
                    </div>
                )}
            </main>
        </div>
    );
}

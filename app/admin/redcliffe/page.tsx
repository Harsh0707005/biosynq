'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, FlaskConical, Search, CalendarClock, CheckCircle2, AlertTriangle, RotateCw } from 'lucide-react';
import Dropdown, { type DropdownOption } from '@/components/admin/Dropdown';

interface Customer {
    id: string;
    name: string | null;
    email: string | null;
    phoneNumber: string | null;
    whatsappNumber: string | null;
    age: number | null;
    gender: string | null;
    addressLine: string | null;
    addressCity: string | null;
    addressState: string | null;
    addressPincode: string | null;
}

interface Slot {
    id: number;
    label: string;
    startTime: string;
    availableSlot: number;
}

interface Booking {
    id: string;
    status: string;
    requestedDate: string | null;
    requestedTime: string | null;
    collectionCity: string | null;
    collectionPincode: string | null;
    redcliffeBookingId: number | null;
    redcliffeStatus: string | null;
    redcliffeError: string | null;
    createdAt: string;
    user: { id: string; name: string | null; phoneNumber: string | null };
}

interface Clash {
    id: string;
    status: string;
    requestedDate: string | null;
    requestedTime: string | null;
}

function today(): string {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function fmt(iso: string): string {
    return new Date(iso).toLocaleString('en-IN', {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    });
}

const INPUT =
    'w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10';

export default function RedcliffeBookingPage() {
    const [configured, setConfigured] = useState<boolean | null>(null);
    const [host, setHost] = useState<string | null>(null);
    const [packagesSet, setPackagesSet] = useState(true);
    const [bookings, setBookings] = useState<Booking[]>([]);
    const [loading, setLoading] = useState(false);

    const [query, setQuery] = useState('');
    const [results, setResults] = useState<Customer[]>([]);
    const [customer, setCustomer] = useState<Customer | null>(null);

    const [address, setAddress] = useState('');
    const [mainAddress, setMainAddress] = useState('');
    const [city, setCity] = useState('');
    const [state, setState] = useState('');
    const [pincode, setPincode] = useState('');
    const [date, setDate] = useState(today());

    const [slots, setSlots] = useState<Slot[]>([]);
    const [slot, setSlot] = useState('');
    const [place, setPlace] = useState<string | null>(null);
    const [checking, setChecking] = useState(false);
    const [booking, setBooking] = useState(false);

    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [clash, setClash] = useState<Clash | null>(null);

    const loadBookings = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/admin/redcliffe/bookings');
            const data = await res.json();
            if (res.ok) {
                setConfigured(Boolean(data.configured));
                setHost(data.host ?? null);
                setPackagesSet(Boolean(data.packagesSet));
                setBookings(Array.isArray(data.bookings) ? data.bookings : []);
            }
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { void loadBookings(); }, [loadBookings]);

    // Type-ahead on the customer field.
    useEffect(() => {
        if (query.trim().length < 2) { setResults([]); return; }
        const t = setTimeout(async () => {
            const res = await fetch(`/api/admin/redcliffe/search?q=${encodeURIComponent(query.trim())}`);
            const data = await res.json().catch(() => ({}));
            setResults(Array.isArray(data.users) ? data.users : []);
        }, 250);
        return () => clearTimeout(t);
    }, [query]);

    // Anything that moves the address invalidates slots looked up for the old one.
    useEffect(() => { setSlots([]); setSlot(''); setPlace(null); }, [address, city, state, pincode, date]);

    const pick = (c: Customer) => {
        setCustomer(c);
        setResults([]);
        setQuery('');
        setAddress(c.addressLine ?? '');
        setCity(c.addressCity ?? '');
        setState(c.addressState ?? '');
        setPincode(c.addressPincode ?? '');
        setError(null);
        setNotice(null);
        setClash(null);
    };

    const checkSlots = async () => {
        setChecking(true); setError(null); setNotice(null);
        try {
            const qs = new URLSearchParams({ date, pincode, city, state, area: mainAddress || address });
            const res = await fetch(`/api/admin/redcliffe/slots?${qs}`);
            const data = await res.json().catch(() => ({}));
            if (!res.ok) { setError(data.error || 'Could not load slots.'); return; }
            if (!data.serviceable) { setError(data.reason || 'Not serviceable.'); setSlots([]); return; }
            setPlace(data.place?.placeName ?? null);
            const open = (data.slots as Slot[]).filter((s) => s.availableSlot > 0);
            setSlots(open);
            setSlot(open[0] ? open[0].startTime : '');
            if (open.length === 0) setError(`Redcliffe has no open slot on ${date}.`);
        } catch {
            setError('Could not reach the server.');
        } finally {
            setChecking(false);
        }
    };

    const submit = async (force = false) => {
        if (!customer) { setError('Pick a customer first.'); return; }
        setBooking(true); setError(null); setNotice(null); setClash(null);
        try {
            const res = await fetch('/api/admin/redcliffe/book', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    userId: customer.id, address, mainAddress, city, state, pincode, date, time: slot, force,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.status === 409 && data.code === 'ACTIVE_BOOKING_EXISTS') { setClash(data.clash); return; }
            if (!res.ok && !data.outcome) { setError(data.error || 'Booking failed.'); return; }
            if (data.outcome?.ok) {
                setNotice(`Booked with Redcliffe — booking ${data.outcome.bookingId}${data.outcome.duplicate ? ' (already existed)' : ''}.`);
                setCustomer(null); setAddress(''); setCity(''); setState(''); setPincode(''); setSlots([]); setSlot('');
            } else {
                setError(`Collection recorded, but Redcliffe refused it: ${data.outcome?.reason ?? 'unknown reason'}`);
            }
            await loadBookings();
        } catch {
            setError('Could not reach the server.');
        } finally {
            setBooking(false);
        }
    };

    const retry = async (id: string) => {
        setError(null); setNotice(null);
        const res = await fetch('/api/admin/redcliffe/book', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ bloodReportId: id }),
        });
        const data = await res.json().catch(() => ({}));
        if (data.outcome?.ok) setNotice(`Booked — Redcliffe booking ${data.outcome.bookingId}.`);
        else setError(data.outcome?.reason || data.error || 'Retry failed.');
        await loadBookings();
    };

    const slotOptions: DropdownOption[] = slots.map((s) => ({
        value: s.startTime,
        label: `${s.label}  ·  ${s.availableSlot} open`,
    }));

    const ready = Boolean(customer && address && city && state && /^\d{6}$/.test(pincode) && date && slot);

    return (
        <div className="space-y-5 w-full max-w-none min-h-full">
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Lab Booking</h1>
                    <p className="text-slate-400 text-sm mt-0.5">
                        Book a Redcliffe home collection by hand{host ? ` · ${host.replace('https://', '')}` : ''}
                    </p>
                </div>
                <button
                    onClick={() => void loadBookings()}
                    className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors"
                    aria-label="Refresh"
                >
                    <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                </button>
            </div>

            {configured === false && (
                <div className="bg-amber-50 border border-amber-100 text-amber-800 rounded-xl px-4 py-3 text-sm">
                    Redcliffe is not configured on this environment. Set <code>REDCLIFFE_API_KEY</code> and{' '}
                    <code>REDCLIFFE_API_HOST</code>, then restart. Nothing on this screen will reach the lab until then.
                </div>
            )}
            {configured && !packagesSet && (
                <div className="bg-amber-50 border border-amber-100 text-amber-800 rounded-xl px-4 py-3 text-sm">
                    <code>REDCLIFFE_PACKAGE_CODES</code> is not set, so every booking will be refused with
                    &ldquo;REDCLIFFE_PACKAGE_CODES is not set&rdquo;. Ask Redcliffe which package codes map to our account.
                </div>
            )}
            {error && <div className="bg-red-50 border border-red-100 text-red-700 rounded-xl px-4 py-3 text-sm">{error}</div>}
            {notice && <div className="bg-teal-50 border border-teal-100 text-teal-700 rounded-xl px-4 py-3 text-sm">{notice}</div>}
            {clash && (
                <div className="bg-amber-50 border border-amber-100 text-amber-800 rounded-xl px-4 py-3 text-sm space-y-2">
                    <p className="flex items-center gap-2">
                        <AlertTriangle size={15} />
                        This customer already has a live collection ({clash.status}
                        {clash.requestedDate ? ` on ${clash.requestedDate} ${clash.requestedTime ?? ''}` : ''}). Booking
                        another sends a second phlebotomist and bills us twice.
                    </p>
                    <button
                        onClick={() => void submit(true)}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-medium hover:bg-amber-700"
                    >
                        Book anyway
                    </button>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
                {/* ---- the form ---- */}
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-3 lg:col-span-2">
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <h2 className="text-sm font-semibold text-slate-900">New home collection</h2>
                            <p className="text-xs text-slate-500 mt-1">Payment is not checked here — this is an ops booking.</p>
                        </div>
                        <FlaskConical size={18} className="text-teal-500" />
                    </div>

                    <div className="space-y-1">
                        <label className="text-xs text-slate-500 font-medium">Customer</label>
                        {customer ? (
                            <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-teal-50 border border-teal-100">
                                <span className="text-sm text-slate-800">
                                    {customer.name || 'Unnamed'}{' '}
                                    <span className="text-slate-400">{customer.phoneNumber ?? ''}</span>
                                </span>
                                <button onClick={() => setCustomer(null)} className="text-xs text-slate-500 hover:text-slate-800">
                                    change
                                </button>
                            </div>
                        ) : (
                            <>
                                <div className="relative">
                                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        value={query}
                                        onChange={(e) => setQuery(e.target.value)}
                                        placeholder="Name, phone or email"
                                        className={`${INPUT} pl-8`}
                                    />
                                </div>
                                {results.length > 0 && (
                                    <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                                        {results.map((c) => (
                                            <button
                                                key={c.id}
                                                onClick={() => pick(c)}
                                                className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50"
                                            >
                                                <span className="text-slate-800">{c.name || 'Unnamed'}</span>{' '}
                                                <span className="text-slate-400 text-xs">{c.phoneNumber ?? c.email ?? ''}</span>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </>
                        )}
                    </div>

                    <div className="space-y-1">
                        <label className="text-xs text-slate-500 font-medium">Address</label>
                        <textarea value={address} onChange={(e) => setAddress(e.target.value)} rows={2} className={INPUT} />
                    </div>
                    <div className="space-y-1">
                        <label className="text-xs text-slate-500 font-medium">Landmark / area</label>
                        <input value={mainAddress} onChange={(e) => setMainAddress(e.target.value)} className={INPUT} />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                        <div className="space-y-1">
                            <label className="text-xs text-slate-500 font-medium">City</label>
                            <input value={city} onChange={(e) => setCity(e.target.value)} className={INPUT} />
                        </div>
                        <div className="space-y-1">
                            <label className="text-xs text-slate-500 font-medium">State</label>
                            <input value={state} onChange={(e) => setState(e.target.value)} className={INPUT} />
                        </div>
                        <div className="space-y-1">
                            <label className="text-xs text-slate-500 font-medium">Pincode</label>
                            <input value={pincode} onChange={(e) => setPincode(e.target.value)} maxLength={6} className={INPUT} />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                            <label className="text-xs text-slate-500 font-medium">Date</label>
                            <input type="date" value={date} min={today()} onChange={(e) => setDate(e.target.value)} className={INPUT} />
                        </div>
                        <div className="space-y-1">
                            <label className="text-xs text-slate-500 font-medium">Slot</label>
                            {slots.length > 0 ? (
                                <Dropdown value={slot} onChange={setSlot} options={slotOptions} className="w-full" />
                            ) : (
                                <button
                                    onClick={() => void checkSlots()}
                                    disabled={checking || !/^\d{6}$/.test(pincode) || !city}
                                    className="w-full flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-40"
                                >
                                    <CalendarClock size={14} />
                                    {checking ? 'Checking…' : 'Check slots'}
                                </button>
                            )}
                        </div>
                    </div>
                    {place && <p className="text-[11px] text-slate-400">Redcliffe placed this at {place}.</p>}

                    <button
                        onClick={() => void submit(false)}
                        disabled={!ready || booking}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                        {booking ? 'Booking…' : 'Book collection'}
                    </button>
                </div>

                {/* ---- recent ---- */}
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 lg:col-span-3">
                    <h2 className="text-sm font-semibold text-slate-900 mb-3">Recent collections</h2>
                    {bookings.length === 0 ? (
                        <p className="text-sm text-slate-400 py-8 text-center">Nothing booked yet.</p>
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {bookings.map((b) => (
                                <div key={b.id} className="py-2.5 flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-sm text-slate-800 truncate">
                                            {b.user.name || 'Unnamed'}{' '}
                                            <span className="text-slate-400 text-xs">{b.user.phoneNumber ?? ''}</span>
                                        </p>
                                        <p className="text-xs text-slate-400">
                                            {b.requestedDate ?? '—'} {b.requestedTime ?? ''} · {b.collectionCity ?? '—'}{' '}
                                            {b.collectionPincode ?? ''} · added {fmt(b.createdAt)}
                                        </p>
                                        {b.redcliffeError && !b.redcliffeBookingId && (
                                            <p className="text-xs text-red-600 mt-0.5">{b.redcliffeError}</p>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {b.redcliffeBookingId ? (
                                            <span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-lg bg-green-50 text-green-700 border border-green-100">
                                                <CheckCircle2 size={12} />
                                                {b.redcliffeBookingId}
                                                {b.redcliffeStatus ? ` · ${b.redcliffeStatus}` : ''}
                                            </span>
                                        ) : (
                                            <>
                                                <span className="text-xs px-2 py-1 rounded-lg bg-slate-50 text-slate-500 border border-slate-200">
                                                    not at lab
                                                </span>
                                                <button
                                                    onClick={() => void retry(b.id)}
                                                    title="Send this collection to Redcliffe"
                                                    className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-teal-600 hover:border-teal-200"
                                                >
                                                    <RotateCw size={13} />
                                                </button>
                                            </>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

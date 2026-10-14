'use client';

import { useState } from 'react';
import { earliestBloodTestDateKey, isBloodTestDateBlocked } from '@/lib/time/ist';

const SLOTS = [
    { label: '7–9 AM', value: '07:00 AM - 09:00 AM' },
    { label: '9–11 AM', value: '09:00 AM - 11:00 AM' },
] as const;

/** Moves a booked home blood collection to another date and window, from the dashboard card. */
export default function RescheduleCollection({
    currentDate,
    currentTime,
    onMoved,
}: {
    currentDate: string | null;
    currentTime: string | null;
    onMoved: (date: string, time: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const [date, setDate] = useState(currentDate || earliestBloodTestDateKey());
    const [slot, setSlot] = useState<string>(
        SLOTS.find((s) => s.value === currentTime)?.value ?? SLOTS[0].value,
    );
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<string | null>(null);

    const submit = async () => {
        if (!date || date < earliestBloodTestDateKey() || isBloodTestDateBlocked(date)) {
            setMessage('Home collection for tomorrow closes at 8:00 PM. Please choose a later date.');
            setDate(earliestBloodTestDateKey());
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
            setOpen(false);
            onMoved(date, slot);
        } catch {
            setMessage('We could not move that slot. Please try again.');
        } finally {
            setBusy(false);
        }
    };

    if (!open) {
        return (
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="mt-3 inline-flex rounded-lg border px-3 py-2 text-xs font-semibold text-[#111111] hover:bg-black/5"
                style={{ borderColor: '#d8d8d2' }}
            >
                Reschedule collection
            </button>
        );
    }

    return (
        <div className="mt-3 rounded-lg border bg-white p-3" style={{ borderColor: '#EEE' }}>
            <p className="text-xs font-semibold text-[#111111]">Pick a new date and window</p>
            <input
                type="date"
                value={date}
                min={earliestBloodTestDateKey()}
                onChange={(e) => setDate(e.target.value)}
                className="mt-2 w-full rounded-lg border px-3 py-2 text-sm"
                style={{ borderColor: '#d8d8d2' }}
            />
            <div className="mt-2 grid grid-cols-2 gap-2">
                {SLOTS.map((s) => (
                    <button
                        key={s.value}
                        type="button"
                        aria-pressed={slot === s.value}
                        onClick={() => setSlot(s.value)}
                        className="rounded-lg border px-3 py-2 text-xs"
                        style={
                            slot === s.value
                                ? { background: '#111111', color: '#fff', borderColor: '#111111' }
                                : { borderColor: '#d8d8d2', color: '#444' }
                        }
                    >
                        {s.label}
                    </button>
                ))}
            </div>
            {message && (
                <p className="mt-2 text-xs" style={{ color: '#b42318' }} role="alert">
                    {message}
                </p>
            )}
            <div className="mt-3 flex items-center gap-3">
                <button
                    type="button"
                    onClick={submit}
                    disabled={busy}
                    className="rounded-lg bg-[#111111] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                    {busy ? 'Saving…' : 'Confirm new slot'}
                </button>
                <button type="button" onClick={() => setOpen(false)} className="text-xs underline text-[#666]">
                    Keep my current slot
                </button>
            </div>
        </div>
    );
}

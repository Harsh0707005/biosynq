'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { CheckCircle, Flame } from 'lucide-react';

interface TrackerCardProps {
    day1StartDate: string | null;
    onDay1Started?: () => void | Promise<void>;
    /** Soft ring when landed from WhatsApp delivered → Start Day 1 CTA. */
    highlightStart?: boolean;
}

function todayIsoDate(): string {
    // IST calendar date for the date picker max/default (not UTC).
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export default function TrackerCard({ day1StartDate, onDay1Started, highlightStart }: TrackerCardProps) {
    const [loading, setLoading] = useState(true);
    const [taken, setTaken] = useState(false);
    const [streak, setStreak] = useState(0);
    const [currentDay, setCurrentDay] = useState(1);
    const [starting, setStarting] = useState(false);
    const [pickingDate, setPickingDate] = useState(false);
    const [pickedDate, setPickedDate] = useState(todayIsoDate());
    const [startError, setStartError] = useState('');
    const [todaySkipped, setTodaySkipped] = useState(false);
    const [skipping, setSkipping] = useState(false);

    useEffect(() => {
        fetchStatus();
        // The 30-day grid can skip a day too, including today.
        window.addEventListener('tracker:status', fetchStatus);
        return () => window.removeEventListener('tracker:status', fetchStatus);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const fetchStatus = async () => {
        try {
            const res = await fetch('/api/tracker/status');
            const data = await res.json();
            if (res.ok) {
                setTaken(data.takenToday);
                setStreak(data.streak);
                setTodaySkipped(Boolean(data.todaySkipped));
                if (typeof data.currentDay === 'number') setCurrentDay(data.currentDay);
            }
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    const handleMarkTaken = async () => {
        setTaken(true); // Optimistic update
        setStreak(prev => prev + 1);
        try {
            await fetch('/api/tracker/status', { method: 'POST' });
        } catch (error) {
            console.error(error);
            setTaken(false); // Revert
            setStreak(prev => prev - 1);
        }
    };

    const setSkippedToday = async (skipped: boolean) => {
        setSkipping(true);
        try {
            const res = await fetch('/api/tracker/skip', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ dateKey: todayIsoDate(), skipped }),
            });
            if (res.ok) {
                await fetchStatus();
                window.dispatchEvent(new Event('tracker:changed'));
            }
        } finally {
            setSkipping(false);
        }
    };

    const startDay1 = async (date?: string) => {
        setStarting(true);
        setStartError('');
        try {
            const res = await fetch('/api/tracker/day1', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(date ? { date } : {}),
            });
            if (!res.ok) {
                const j = await res.json().catch(() => ({}));
                setStartError(j.error || 'Could not start Day 1. Please try again.');
                return;
            }
            await onDay1Started?.();
        } catch {
            setStartError('Could not start Day 1. Please try again.');
        } finally {
            setStarting(false);
        }
    };

    if (loading) return <div className="h-48 bg-white rounded-2xl animate-pulse"></div>;

    if (!day1StartDate) {
        return (
            <div
                className={`bg-white rounded-2xl p-5 border h-full flex flex-col transition-shadow ${
                    highlightStart ? 'ring-2 ring-offset-2 ring-[#111111] shadow-md' : ''
                }`}
                style={{ borderColor: '#EEE' }}
            >
                <h3 className="text-base font-semibold mb-0.5 text-[#111111]">Your Daily Sachet</h3>
                <p className="text-[#8a8a84] text-xs mb-4">
                    Your 30-day tracker hasn&apos;t started yet — start it whenever you take your first sachet.
                </p>

                {startError && <p className="text-xs text-red-600 mb-3">{startError}</p>}

                <div className="mt-auto flex flex-col gap-2">
                    <button
                        type="button"
                        disabled={starting}
                        onClick={() => startDay1()}
                        className="w-full text-white py-3.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition hover:opacity-90 disabled:opacity-50"
                        style={{ background: '#111111' }}
                    >
                        <span>💊</span>
                        {starting ? 'Starting…' : 'Start Day 1 Today'}
                    </button>

                    {pickingDate ? (
                        <div className="rounded-xl border p-3" style={{ borderColor: '#EEE' }}>
                            <label className="text-[11px] font-medium text-[#8a8a84] block mb-1.5">
                                I actually started on
                            </label>
                            <div className="flex gap-2">
                                <input
                                    type="date"
                                    value={pickedDate}
                                    max={todayIsoDate()}
                                    onChange={(e) => setPickedDate(e.target.value)}
                                    className="flex-1 rounded-lg border px-2.5 py-2 text-sm outline-none"
                                    style={{ borderColor: '#DDD' }}
                                />
                                <button
                                    type="button"
                                    disabled={starting}
                                    onClick={() => startDay1(pickedDate)}
                                    className="rounded-lg px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-50 hover:opacity-90 transition"
                                    style={{ background: '#FF4800' }}
                                >
                                    Confirm
                                </button>
                            </div>
                        </div>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setPickingDate(true)}
                            className="text-xs underline transition-colors"
                            style={{ color: '#FF4800' }}
                        >
                            Started already? Choose your start date
                        </button>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className="bg-white rounded-2xl p-5 border h-full flex flex-col" style={{ borderColor: '#EEE' }}>
            <div className="flex justify-between items-start mb-4">
                <div>
                    <h3 className="text-base font-semibold mb-0.5 text-[#111111]">Your Daily Sachet</h3>
                    <p className="text-[#8a8a84] text-xs">Day {currentDay} of 30</p>
                </div>
                <div className="flex items-center gap-1 px-3 py-1 rounded-full border" style={{ background: '#FFF5F0', borderColor: '#FF480033' }}>
                    <Flame size={14} style={{ color: '#FF4800', fill: '#FF4800' }} />
                    <span className="text-xs font-bold" style={{ color: '#FF4800' }}>{streak} Day Streak</span>
                </div>
            </div>

            <div className="mb-5">
                <p className="text-xs font-medium text-[#8a8a84] mb-2 uppercase tracking-wide">Status</p>
                {todaySkipped ? (
                    <div className="flex items-center gap-2 text-[#8a8a84]">
                        <div className="w-[18px] h-[18px] border-2 border-[#DDD] rounded-sm" />
                        <span className="text-sm font-semibold">Skipped today</span>
                    </div>
                ) : taken ? (
                    <div className="flex items-center gap-2" style={{ color: '#111111' }}>
                        <CheckCircle size={18} style={{ color: '#1B5E3F' }} />
                        <span className="text-sm font-semibold">Taken today</span>
                    </div>
                ) : (
                    <div className="flex items-center gap-2 text-[#8a8a84]">
                        <div className="w-[18px] h-[18px] border-2 border-[#DDD] rounded-sm" />
                        <span className="text-sm font-semibold">Pending</span>
                    </div>
                )}
            </div>

            <div className="mt-auto flex flex-col gap-2">
                {todaySkipped ? (
                    <>
                        <p className="text-xs text-[#8a8a84]">
                            Today does not count as a day, so the rest of your plan moves back by one day.
                        </p>
                        <button
                            type="button"
                            disabled={skipping}
                            onClick={() => setSkippedToday(false)}
                            className="w-full text-white py-3.5 rounded-xl text-sm font-semibold transition hover:opacity-90 disabled:opacity-50"
                            style={{ background: '#111111' }}
                        >
                            {skipping ? 'Updating…' : 'Undo skip'}
                        </button>
                    </>
                ) : taken ? (
                    <button
                        disabled
                        className="w-full py-3.5 rounded-xl flex items-center justify-center gap-2 text-sm font-semibold cursor-default border"
                        style={{ background: '#F4F4F4', borderColor: '#EEE', color: '#8a8a84' }}
                    >
                        <CheckCircle size={16} style={{ color: '#1B5E3F' }} />
                        Sachet Taken Today
                    </button>
                ) : (
                    <button
                        onClick={handleMarkTaken}
                        className="w-full text-white py-3.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition hover:opacity-90"
                        style={{ background: '#111111' }}
                    >
                        <span>💊</span>
                        Take Today&apos;s Sachet
                    </button>
                )}

                {!todaySkipped && !taken && (
                    <button
                        type="button"
                        disabled={skipping}
                        onClick={() => setSkippedToday(true)}
                        className="text-xs underline text-[#8a8a84] disabled:opacity-50"
                    >
                        {skipping ? 'Updating…' : 'Skip today — it will not count as a day'}
                    </button>
                )}

                <Link
                    href="/report/nutrient-plan"
                    className="text-xs flex items-center justify-center gap-1 mt-1 underline transition-colors"
                    style={{ color: '#FF4800' }}
                >
                    Why these nutrients today?
                </Link>
            </div>
        </div>
    );
}

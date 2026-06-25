'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { CheckCircle, Flame, Bell } from 'lucide-react';

interface TrackerCardProps {
    enrolledFrom?: string;
}

export default function TrackerCard({ enrolledFrom }: TrackerCardProps) {
    const [loading, setLoading] = useState(true);
    const [taken, setTaken] = useState(false);
    const [streak, setStreak] = useState(0);
    const [currentDay, setCurrentDay] = useState(1);
    const [reminderSending, setReminderSending] = useState(false);

    // Calculate current day of 30-day cycle based on enrollment date
    useEffect(() => {
        if (enrolledFrom) {
            const startDate = new Date(enrolledFrom);
            const today = new Date();
            const diffTime = today.getTime() - startDate.getTime();
            const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
            const dayInCycle = (diffDays % 30) + 1;
            setCurrentDay(dayInCycle > 0 ? dayInCycle : 1);
        }
    }, [enrolledFrom]);

    useEffect(() => {
        fetchStatus();
    }, []);

    const fetchStatus = async () => {
        try {
            const res = await fetch('/api/tracker/status');
            const data = await res.json();
            if (res.ok) {
                setTaken(data.takenToday);
                setStreak(data.streak);
                // Only use API currentDay if enrollment date is not available
                // Otherwise, the enrollment-based calculation takes precedence
                if (data.currentDay && !enrolledFrom) {
                    setCurrentDay(data.currentDay);
                }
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

    const handleSimulateReminder = async () => {
        setReminderSending(true);
        try {
            await fetch('/api/whatsapp/send-reminder', { method: 'POST' });
            alert('Simulation: WhatsApp reminder sent! Check console logs.');
        } catch (error) {
            alert('Failed to send reminder');
        } finally {
            setReminderSending(false);
        }
    };

    if (loading) return <div className="h-48 bg-white rounded-2xl animate-pulse"></div>;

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
                {taken ? (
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
                {taken ? (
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
                        Take Today's Sachet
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

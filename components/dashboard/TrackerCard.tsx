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
        <div className="bg-white rounded-3xl p-6 shadow-lg border border-slate-100 h-full relative overflow-hidden flex flex-col">
            {/* Background pattern - subtle for white theme */}
            <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-50 rounded-full blur-2xl transform translate-x-10 -translate-y-10"></div>

            <div className="relative z-10 flex flex-col h-full justify-between flex-grow">
                <div>
                    <div className="flex justify-between items-start mb-4">
                        <div>
                            <h3 className="text-xl font-bold mb-1 text-slate-900">Your Daily Sachet</h3>
                            <p className="text-slate-500 text-sm">Day {currentDay} of 30</p>
                        </div>
                        <div className="flex items-center gap-1 bg-orange-50 px-3 py-1 rounded-full border border-orange-100">
                            <Flame size={16} className="text-orange-500 fill-orange-500" />
                            <span className="font-bold text-orange-700">{streak} Day Streak</span>
                        </div>
                    </div>
                    
                    <div className="mb-4">
                        <p className="text-sm font-medium text-slate-700 mb-2">Status:</p>
                        {taken ? (
                            <div className="flex items-center gap-2 text-green-700">
                                <CheckCircle className="text-green-500" size={20} />
                                <span className="font-semibold">✔ Taken</span>
                            </div>
                        ) : (
                            <div className="flex items-center gap-2 text-slate-500">
                                <div className="w-5 h-5 border-2 border-slate-300 rounded"></div>
                                <span className="font-semibold">◻ Pending</span>
                            </div>
                        )}
                    </div>
                </div>

                <div className="mt-6 flex flex-col gap-3">
                    {taken ? (
                        <button disabled className="w-full bg-green-50 py-4 rounded-xl flex items-center justify-center gap-2 font-bold cursor-default border border-green-100">
                            <CheckCircle className="text-green-500" />
                            <span className="text-green-700">Sachet Taken Today</span>
                        </button>
                    ) : (
                        <button
                            onClick={handleMarkTaken}
                            className="w-full bg-gradient-to-r from-teal-500 to-cyan-500 text-white py-4 rounded-xl font-bold hover:shadow-lg transition-all shadow-md flex items-center justify-center gap-2"
                        >
                            <span className="text-xl">💊</span>
                            Take Today's Sachet
                        </button>
                    )}

                    <Link 
                        href="/report/nutrient-plan" 
                        className="text-xs text-teal-600 hover:text-teal-700 flex items-center justify-center gap-1 mt-1 transition-colors underline"
                    >
                        Why these nutrients today?
                    </Link>
                </div>
            </div>
        </div>
    );
}

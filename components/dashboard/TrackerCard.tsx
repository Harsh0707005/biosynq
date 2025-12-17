'use client';

import { useState, useEffect } from 'react';
import { CheckCircle, Flame, Bell } from 'lucide-react';

export default function TrackerCard() {
    const [loading, setLoading] = useState(true);
    const [taken, setTaken] = useState(false);
    const [streak, setStreak] = useState(0);
    const [reminderSending, setReminderSending] = useState(false);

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
                    <div className="flex justify-between items-start">
                        <div>
                            <h3 className="text-xl font-bold mb-1 text-slate-900">Daily Sachet Tracker</h3>
                            <p className="text-slate-500 text-sm">Keep your streak alive!</p>
                        </div>
                        <div className="flex items-center gap-1 bg-orange-50 px-3 py-1 rounded-full border border-orange-100">
                            <Flame size={16} className="text-orange-500 fill-orange-500" />
                            <span className="font-bold text-orange-700">{streak} Day Streak</span>
                        </div>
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
                            className="w-full bg-indigo-600 text-white py-4 rounded-xl font-bold hover:bg-indigo-700 transition-all shadow-md hover:shadow-lg flex items-center justify-center gap-2"
                        >
                            <span className="text-xl">💊</span>
                            Mark as Taken
                        </button>
                    )}

                    <button
                        onClick={handleSimulateReminder}
                        disabled={reminderSending}
                        className="text-xs text-indigo-400 hover:text-indigo-600 flex items-center justify-center gap-1 mt-1 transition-colors"
                    >
                        <Bell size={12} />
                        {reminderSending ? 'Sending...' : '[Dev] Simulate WhatsApp Reminder'}
                    </button>
                </div>
            </div>
        </div>
    );
}

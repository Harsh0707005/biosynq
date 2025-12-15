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
        <div className="bg-gradient-to-br from-indigo-500 to-purple-600 rounded-3xl p-6 text-white shadow-xl relative overflow-hidden">
            {/* Background pattern */}
            <div className="absolute top-0 right-0 w-32 h-32 bg-white opacity-10 rounded-full blur-2xl transform translate-x-10 -translate-y-10"></div>

            <div className="relative z-10 flex flex-col h-full justify-between">
                <div>
                    <div className="flex justify-between items-start">
                        <div>
                            <h3 className="text-xl font-bold mb-1">Daily Sachet Tracker</h3>
                            <p className="text-indigo-100 text-sm opacity-90">Keep your streak alive!</p>
                        </div>
                        <div className="flex items-center gap-1 bg-white/20 backdrop-blur-sm px-3 py-1 rounded-full">
                            <Flame size={16} className="text-orange-300 fill-orange-300" />
                            <span className="font-bold">{streak} Day Streak</span>
                        </div>
                    </div>
                </div>

                <div className="mt-6 flex flex-col gap-3">
                    {taken ? (
                        <button disabled className="w-full bg-white/20 backdrop-blur-md py-4 rounded-xl flex items-center justify-center gap-2 font-bold cursor-default">
                            <CheckCircle className="text-green-300" />
                            Sachet Taken Today
                        </button>
                    ) : (
                        <button
                            onClick={handleMarkTaken}
                            className="w-full bg-white text-indigo-600 py-4 rounded-xl font-bold hover:bg-indigo-50 transition-all shadow-lg flex items-center justify-center gap-2"
                        >
                            <span className="text-xl">💊</span>
                            Mark as Taken
                        </button>
                    )}

                    <button
                        onClick={handleSimulateReminder}
                        disabled={reminderSending}
                        className="text-xs text-indigo-200 hover:text-white flex items-center justify-center gap-1 mt-1 transition-colors"
                    >
                        <Bell size={12} />
                        {reminderSending ? 'Sending...' : '[Dev] Simulate WhatsApp Reminder'}
                    </button>
                </div>
            </div>
        </div>
    );
}

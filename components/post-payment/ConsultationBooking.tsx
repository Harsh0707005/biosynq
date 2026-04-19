'use client';

import { useState } from 'react';
import { ArrowRight, Phone } from 'lucide-react';

export default function ConsultationBooking({ onNext, initialData }: { onNext: () => void, initialData?: any }) {
    const [date, setDate] = useState(initialData?.preferredDate || '');
    const [time, setTime] = useState(initialData?.preferredTime || '');
    const [loading, setLoading] = useState(false);

    const handleBook = async () => {
        if (!date || !time) {
            alert('Please select date and time');
            return;
        }
        setLoading(true);
        try {
            const res = await fetch('/api/consultation/book', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ preferredDate: date, preferredTime: time }),
            });
            const json = await res.json().catch(() => ({}));
            if (res.status === 409) {
                alert(typeof json.message === 'string' ? json.message : 'You already have a consultation in progress.');
                return;
            }
            if (!res.ok) {
                alert(typeof json.error === 'string' ? json.error : 'Failed to book');
                return;
            }
            onNext();
        } catch (e) {
            console.error(e);
            alert('Failed to book');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-2xl font-bold text-slate-800 mb-2">Would You Like a Free Consultation Call?</h2>
                <p className="text-slate-500">
                    Our expert will help review your current symptoms, goals, diet, and guide you on understanding your plan better.
                </p>
            </div>

            {/* Expert Photo Placeholder */}
            <div className="bg-gradient-to-br from-teal-50 to-cyan-50 rounded-xl p-8 text-center border-2 border-teal-200">
                <div className="w-24 h-24 bg-teal-200 rounded-full mx-auto mb-4 flex items-center justify-center">
                    <Phone size={40} className="text-teal-600" />
                </div>
                <p className="text-slate-600 text-sm mb-6">👤 Photo of the expert / nutritionist</p>

                <div className="bg-white rounded-xl p-6 mb-6">
                    <label className="block text-sm font-medium text-slate-700 mb-2">Preferred Date</label>
                    <input
                        type="date"
                        min={new Date().toISOString().split('T')[0]}
                        className="w-full p-3 border-2 border-slate-200 rounded-xl mb-4 bg-white focus:outline-none focus:border-teal-500"
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                    />

                    <label className="block text-sm font-medium text-slate-700 mb-2">Preferred Time</label>
                    <select
                        className="w-full p-3 border-2 border-slate-200 rounded-xl bg-white focus:outline-none focus:border-teal-500"
                        value={time}
                        onChange={(e) => setTime(e.target.value)}
                    >
                        <option value="">Select Time</option>
                        <option value="09:00">09:00 AM</option>
                        <option value="11:00">11:00 AM</option>
                        <option value="14:00">02:00 PM</option>
                        <option value="16:00">04:00 PM</option>
                        <option value="18:00">06:00 PM</option>
                    </select>
                </div>

                <div className="flex gap-3">
                    <button
                        onClick={onNext}
                        className="flex-1 py-3 rounded-xl font-bold text-slate-600 hover:bg-slate-100 border-2 border-slate-200 transition-colors"
                    >
                        🔁 Maybe Later
                    </button>
                    <button
                        onClick={handleBook}
                        disabled={loading || !date || !time}
                        className="flex-1 bg-gradient-to-r from-teal-500 to-cyan-500 text-white py-3 rounded-xl font-bold hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {loading ? 'Booking...' : '📞 Book a Call'}
                    </button>
                </div>
            </div>

            <button
                onClick={onNext}
                className="w-full bg-gradient-to-r from-teal-500 to-cyan-500 text-white py-4 rounded-full font-bold text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2"
            >
                Continue
                <ArrowRight size={20} />
            </button>
        </div>
    );
}

'use client';

import { useState } from 'react';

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
            await fetch('/api/consultation/book', {
                method: 'POST',
                body: JSON.stringify({ preferredDate: date, preferredTime: time })
            });
            onNext();
        } catch (e) {
            console.error(e);
            alert('Failed to book');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div>
            <h2 className="text-xl font-bold text-slate-800 mb-4">Expert Consultation</h2>
            <p className="text-slate-500 mb-6">
                Your plan includes a 15-minute call with our nutritionist. Pick a slot that works for you.
            </p>

            <div className="bg-teal-50 border border-teal-100 rounded-xl p-6 mb-8">
                <label className="block text-sm font-medium text-slate-700 mb-1">Preferred Date</label>
                <input
                    type="date"
                    className="w-full p-3 border border-slate-200 rounded-lg mb-4 bg-white"
                    onChange={(e) => setDate(e.target.value)}
                />

                <label className="block text-sm font-medium text-slate-700 mb-1">Preferred Time</label>
                <select
                    className="w-full p-3 border border-slate-200 rounded-lg bg-white"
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

            <div className="flex gap-4">
                <button
                    onClick={onNext}
                    className="flex-1 py-3 rounded-xl font-bold text-slate-500 hover:bg-slate-100"
                >
                    Skip for Now
                </button>
                <button
                    onClick={handleBook}
                    disabled={loading}
                    className="flex-1 bg-teal-600 text-white py-3 rounded-xl font-bold hover:bg-teal-700"
                >
                    {loading ? 'Booking...' : 'Confirm Booking'}
                </button>
            </div>
        </div>
    );
}

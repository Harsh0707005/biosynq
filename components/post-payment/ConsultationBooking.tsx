'use client';

import { useState } from 'react';
import { ArrowRight, Phone } from 'lucide-react';
import {
    addIstCalendarDays,
    getIstClock,
    isBookingDateBlockedByNextDayCutoff,
} from '@/lib/time/ist';

export default function ConsultationBooking({ onNext, initialData }: { onNext: () => void, initialData?: any }) {
    const [date, setDate] = useState(initialData?.preferredDate || '');
    const [time, setTime] = useState(initialData?.preferredTime || '');
    const [loading, setLoading] = useState(false);

    const now = new Date();
    const minDate = getIstClock(now).dateKey;
    const tomorrowKey = addIstCalendarDays(minDate, 1);
    const blockedTomorrow = isBookingDateBlockedByNextDayCutoff(tomorrowKey, now)
        ? tomorrowKey
        : null;

    const handleDateChange = (value: string) => {
        if (value && isBookingDateBlockedByNextDayCutoff(value)) {
            alert('Bookings for tomorrow are closed after 10:00 PM IST. Please choose another date.');
            setDate('');
            return;
        }
        setDate(value);
    };

    const handleBook = async () => {
        if (!date || !time) {
            alert('Please select date and time');
            return;
        }
        if (isBookingDateBlockedByNextDayCutoff(date)) {
            alert('Bookings for tomorrow are closed after 10:00 PM IST. Please choose another date.');
            setDate('');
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
                <h2 className="mb-2" style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: '24px', color: '#111111' }}>
                    Would You Like a Free Consultation Call?
                </h2>
                <p className="text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>
                    Our expert will help review your current symptoms, goals, diet, and guide you on understanding your plan better.
                </p>
            </div>

            <div className="p-6 text-center" style={{ background: '#F4F4F4', borderRadius: '6px', border: '1px solid #DDD' }}>
                <div className="w-20 h-20 rounded-full mx-auto mb-4 flex items-center justify-center" style={{ background: '#DDD' }}>
                    <Phone size={32} style={{ color: '#999' }} />
                </div>
                <p className="text-sm mb-6" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>Our senior nutritionist will review your plan with you.</p>

                <div className="bg-white p-5 mb-5" style={{ borderRadius: '6px', border: '1px solid #DDD' }}>
                    <label className="block text-sm font-semibold mb-2 text-left" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>Preferred Date</label>
                    <input
                        type="date"
                        min={minDate}
                        className="w-full p-3 mb-4 focus:outline-none"
                        style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                        onFocus={(e) => (e.currentTarget.style.borderColor = '#FF4800')}
                        onBlur={(e) => (e.currentTarget.style.borderColor = '#CCC')}
                        value={date}
                        onChange={(e) => handleDateChange(e.target.value)}
                    />
                    {blockedTomorrow ? (
                        <p className="text-left text-xs mb-4" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>
                            After 10:00 PM IST, tomorrow ({blockedTomorrow}) is not available.
                        </p>
                    ) : null}

                    <label className="block text-sm font-semibold mb-2 text-left" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>Preferred Time</label>
                    <select
                        className="w-full p-3 focus:outline-none bg-white"
                        style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                        onFocus={(e) => (e.currentTarget.style.borderColor = '#FF4800')}
                        onBlur={(e) => (e.currentTarget.style.borderColor = '#CCC')}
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
                        className="flex-1 py-3 text-sm font-semibold transition"
                        style={{ border: '2px solid #CCC', borderRadius: '6px', color: '#111111', background: '#fff', fontFamily: 'DM Sans, sans-serif' }}
                    >
                        Maybe Later
                    </button>
                    <button
                        onClick={handleBook}
                        disabled={loading || !date || !time}
                        className="flex-1 py-3 text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition"
                        style={{ background: '#111111', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                    >
                        {loading ? 'Booking...' : 'Book a Call'}
                    </button>
                </div>
            </div>

            <button
                onClick={onNext}
                className="w-full text-white py-3 font-semibold text-sm flex items-center justify-center gap-2 transition"
                style={{ background: '#111111', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
            >
                Continue
                <ArrowRight size={16} />
            </button>
        </div>
    );
}

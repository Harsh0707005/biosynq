'use client';

import { useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import { CONTACT_INQUIRY_TYPES, CONTACT_LIMITS, validateContactMessage } from '@/lib/contact/contactMessage';

const FIELD =
    'mt-1.5 w-full rounded-xl border bg-white px-3.5 py-3 text-[14.5px] text-[#111] outline-none transition-colors focus:border-[#FF4800]';
const BORDER = { borderColor: '#E7DECF' } as const;

const EMPTY = { name: '', email: '', phone: '', inquiryType: '', subject: '', message: '', website: '' };

export default function ContactForm() {
    const [values, setValues] = useState(EMPTY);
    const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
    const [error, setError] = useState<string | null>(null);

    const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
        setValues((v) => ({ ...v, [key]: e.target.value }));

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        const problem = validateContactMessage(values);
        if (problem) {
            setError(problem);
            return;
        }
        setStatus('sending');
        setError(null);
        try {
            const res = await fetch('/api/contact', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(values),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(data?.error || 'We could not send that just now. Please message us on WhatsApp instead.');
                setStatus('idle');
                return;
            }
            setStatus('sent');
            setValues(EMPTY);
        } catch {
            setError('We could not send that just now. Please message us on WhatsApp instead.');
            setStatus('idle');
        }
    };

    if (status === 'sent') {
        return (
            <div className="rounded-3xl border p-8 text-center" style={{ ...BORDER, background: '#FAF7F2' }} role="status">
                <CheckCircle2 className="mx-auto" size={36} style={{ color: '#1B5E3F' }} />
                <h3 className="mt-3 text-[24px]" style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: '#111' }}>
                    Message sent
                </h3>
                <p className="mt-2 text-[14.5px] leading-relaxed" style={{ color: '#555' }}>
                    Thank you. We will reply to your email within one working day. For anything urgent, WhatsApp is quickest.
                </p>
                <button
                    type="button"
                    onClick={() => setStatus('idle')}
                    className="mt-5 text-[14px] font-semibold underline underline-offset-4"
                    style={{ color: '#FF4800' }}
                >
                    Send another message
                </button>
            </div>
        );
    }

    return (
        <form onSubmit={submit} noValidate className="space-y-4">
            <label className="block">
                <span className="text-[13.5px] font-semibold text-[#111]">
                    Your name <span style={{ color: '#FF4800' }}>*</span>
                </span>
                <input value={values.name} onChange={set('name')} maxLength={CONTACT_LIMITS.name} autoComplete="name" required className={FIELD} style={BORDER} />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                    <span className="text-[13.5px] font-semibold text-[#111]">
                        Email <span style={{ color: '#FF4800' }}>*</span>
                    </span>
                    <input type="email" inputMode="email" value={values.email} onChange={set('email')} maxLength={CONTACT_LIMITS.email} autoComplete="email" required className={FIELD} style={BORDER} />
                </label>
                <label className="block">
                    <span className="text-[13.5px] font-semibold text-[#111]">Phone (optional)</span>
                    <input type="tel" inputMode="tel" value={values.phone} onChange={set('phone')} maxLength={CONTACT_LIMITS.phone} autoComplete="tel" className={FIELD} style={BORDER} />
                </label>
            </div>
            <label className="block">
                <span className="text-[13.5px] font-semibold text-[#111]">
                    What is this about? <span style={{ color: '#FF4800' }}>*</span>
                </span>
                <select value={values.inquiryType} onChange={set('inquiryType')} required className={FIELD} style={BORDER}>
                    <option value="">Choose one…</option>
                    {CONTACT_INQUIRY_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                            {t.label}
                        </option>
                    ))}
                </select>
            </label>
            <label className="block">
                <span className="text-[13.5px] font-semibold text-[#111]">
                    Subject <span style={{ color: '#FF4800' }}>*</span>
                </span>
                <input value={values.subject} onChange={set('subject')} maxLength={CONTACT_LIMITS.subject} required className={FIELD} style={BORDER} />
            </label>
            <label className="block">
                <span className="text-[13.5px] font-semibold text-[#111]">
                    Your message <span style={{ color: '#FF4800' }}>*</span>
                </span>
                <textarea value={values.message} onChange={set('message')} maxLength={CONTACT_LIMITS.message} rows={6} required className={`${FIELD} resize-y`} style={BORDER} />
            </label>

            {/* Honeypot: invisible to people, tempting to bots. */}
            <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <label>
                    Website
                    <input tabIndex={-1} autoComplete="off" value={values.website} onChange={set('website')} />
                </label>
            </div>

            {error && (
                <p className="text-[13.5px]" style={{ color: '#C0392B' }} role="alert">
                    {error}
                </p>
            )}

            <button
                type="submit"
                disabled={status === 'sending'}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full px-6 py-4 text-[15.5px] font-semibold text-white disabled:opacity-60"
                style={{ background: '#FF4800' }}
            >
                {status === 'sending' ? (
                    <>
                        <Loader2 className="size-4 animate-spin" />
                        Sending…
                    </>
                ) : (
                    <>
                        Send message
                        <ArrowRight size={16} />
                    </>
                )}
            </button>
        </form>
    );
}

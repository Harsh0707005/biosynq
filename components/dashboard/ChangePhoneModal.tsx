'use client';

import { useEffect, useState } from 'react';
import CountryCodeDropdown from '@/components/CountryCodeDropdown';
import OTPInput from '@/components/OTPInput';

const RULE = '#EEE';
const BLACK = '#111111';
const ORANGE = '#FF4800';

type Step = 'phone' | 'otp';

function digitsOnly(value: string): string {
    return value.replace(/\D/g, '');
}

function toLocalTenDigit(phone: string): string {
    let digits = digitsOnly(phone);
    if (digits.startsWith('91') && digits.length > 10) {
        digits = digits.slice(-10);
    }
    return digits.slice(0, 10);
}

interface ChangePhoneModalProps {
    currentPhoneNumber: string;
    onClose: () => void;
    onSuccess: (phoneNumber: string) => void;
}

export default function ChangePhoneModal({
    currentPhoneNumber,
    onClose,
    onSuccess,
}: ChangePhoneModalProps) {
    const [step, setStep] = useState<Step>('phone');
    const [countryCode, setCountryCode] = useState('+91');
    const [phoneNumber, setPhoneNumber] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [resendTimer, setResendTimer] = useState(0);
    const [pendingPhone, setPendingPhone] = useState('');

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !loading) onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [loading, onClose]);

    useEffect(() => {
        if (resendTimer <= 0) return;
        const timer = setTimeout(() => setResendTimer((t) => t - 1), 1000);
        return () => clearTimeout(timer);
    }, [resendTimer]);

    const handleSendOtp = async () => {
        setError('');
        if (phoneNumber.length < 10) {
            setError('Please enter a valid 10-digit mobile number.');
            return;
        }

        const fullPhoneNumber = `${countryCode}${phoneNumber}`;
        const currentLocal = toLocalTenDigit(currentPhoneNumber);
        if (phoneNumber === currentLocal) {
            setError('This is already your phone number.');
            return;
        }

        setLoading(true);
        try {
            const res = await fetch('/api/auth/phone-change/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phoneNumber: fullPhoneNumber }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || 'Failed to send WhatsApp OTP');
            }

            setPendingPhone(fullPhoneNumber);
            setStep('otp');
            setResendTimer(60);
        } catch (err: any) {
            setError(err.message || 'Failed to send OTP. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleResendOtp = async () => {
        if (resendTimer > 0 || !pendingPhone) return;
        setError('');
        setLoading(true);
        try {
            const res = await fetch('/api/auth/phone-change/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phoneNumber: pendingPhone }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || 'Failed to resend WhatsApp OTP');
            }
            setResendTimer(60);
        } catch (err: any) {
            setError(err.message || 'Failed to resend OTP. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = async (otp: string) => {
        setError('');
        setLoading(true);
        try {
            const res = await fetch('/api/auth/phone-change/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    phoneNumber: pendingPhone,
                    code: otp,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || 'Invalid OTP. Please try again.');
            }

            onSuccess(data.user?.phoneNumber || pendingPhone);
        } catch (err: any) {
            setError(err.message || 'Invalid OTP. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div
            className="modal-overlay fixed inset-0 z-[110] flex items-center justify-center bg-[rgba(26,26,24,0.52)] backdrop-blur-[3px] p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="change-phone-title"
            onClick={(e) => {
                if (e.target === e.currentTarget && !loading) onClose();
            }}
        >
            <div
                className="modal-card w-full max-w-sm rounded-2xl border bg-white p-6 shadow-2xl"
                style={{ borderColor: RULE }}
            >
                <div className="flex items-start justify-between gap-3 mb-4">
                    <div>
                        <h2 id="change-phone-title" className="font-dash-serif text-lg text-[#111111]">
                            Change phone number
                        </h2>
                        <p className="text-xs text-[#8a8a84] mt-1 leading-relaxed">
                            {step === 'phone'
                                ? 'Enter your new number. We will send a 6-digit OTP on WhatsApp.'
                                : `Enter the OTP sent to ${pendingPhone}.`}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={loading}
                        className="text-[#8a8a84] hover:text-[#111111] text-xl leading-none disabled:opacity-50"
                        aria-label="Close"
                    >
                        ×
                    </button>
                </div>

                {error ? (
                    <div
                        className="mb-4 rounded-lg border px-3 py-2 text-xs"
                        style={{ borderColor: `${ORANGE}44`, color: ORANGE, background: '#FFF5F0' }}
                    >
                        {error}
                    </div>
                ) : null}

                {step === 'phone' ? (
                    <div className="space-y-4">
                        <div>
                            <label className="block text-[10px] uppercase tracking-wide text-[#8a8a84] mb-1.5">
                                Current number
                            </label>
                            <div className="text-sm font-medium text-ink">{currentPhoneNumber || '—'}</div>
                        </div>
                        <div>
                            <label className="block text-[10px] uppercase tracking-wide text-[#8a8a84] mb-1.5">
                                New number
                            </label>
                            <div className="flex gap-2">
                                <CountryCodeDropdown
                                    value={countryCode}
                                    onChange={setCountryCode}
                                    disabled={loading}
                                    options={[{ value: '+91', label: '+91', flag: '🇮🇳' }]}
                                />
                                <input
                                    type="tel"
                                    inputMode="numeric"
                                    maxLength={10}
                                    value={phoneNumber}
                                    onChange={(e) => setPhoneNumber(digitsOnly(e.target.value).slice(0, 10))}
                                    disabled={loading}
                                    placeholder="10-digit mobile"
                                    className="flex-1 rounded-xl border px-3 py-2.5 text-sm outline-none focus:border-[#111111]/40 disabled:bg-[#F4F4F4]"
                                    style={{ borderColor: RULE }}
                                />
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={handleSendOtp}
                            disabled={loading || phoneNumber.length < 10}
                            className="w-full rounded-xl py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                            style={{ background: BLACK }}
                        >
                            {loading ? 'Sending…' : 'Send OTP on WhatsApp'}
                        </button>
                    </div>
                ) : (
                    <div className="space-y-4">
                        <OTPInput onComplete={handleVerifyOtp} disabled={loading} />
                        <div className="text-center text-xs text-[#8a8a84]">
                            {resendTimer > 0 ? (
                                <span>Resend OTP in {resendTimer}s</span>
                            ) : (
                                <button
                                    type="button"
                                    onClick={handleResendOtp}
                                    disabled={loading}
                                    className="font-semibold hover:underline disabled:opacity-50"
                                    style={{ color: ORANGE }}
                                >
                                    Resend OTP
                                </button>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                setStep('phone');
                                setError('');
                            }}
                            disabled={loading}
                            className="w-full rounded-xl border py-2.5 text-sm font-semibold transition hover:bg-[#F4F4F4] disabled:opacity-50"
                            style={{ borderColor: RULE, color: BLACK }}
                        >
                            Change number
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

'use client';

import { useEffect, useState } from 'react';
import { RecaptchaVerifier, ConfirmationResult } from 'firebase/auth';
import { initializeRecaptcha, sendOTP, verifyOTP } from '@/lib/firebase/auth';
import { useAuth } from '@/contexts/AuthContext';
import OTPInput from '@/components/OTPInput';
import CountryCodeDropdown from '@/components/CountryCodeDropdown';

const BLACK = '#111111';
const ORANGE = '#FF4800';
const GREY = '#666666';
const LIGHT = '#F4F4F4';
const BORDER = '#CCCCCC';
const WHITE = '#FFFFFF';

/** Client-side channel switch — set NEXT_PUBLIC_AUTH_OTP_PROVIDER=firebase to revert to SMS. */
function isWhatsAppOtpEnabled(): boolean {
    const provider = (process.env.NEXT_PUBLIC_AUTH_OTP_PROVIDER || 'whatsapp').toLowerCase();
    return provider !== 'firebase';
}

type Step = 'confirm' | 'otp';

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

function maskPhone(local: string): string {
    if (local.length < 4) return local;
    return `${local.slice(0, 2)}******${local.slice(-2)}`;
}

interface ReportUnlockOtpProps {
    initialPhoneNumber?: string;
    userName?: string;
    onUnlocked: () => void;
}

export default function ReportUnlockOtp({
    initialPhoneNumber = '',
    userName,
    onUnlocked,
}: ReportUnlockOtpProps) {
    const { login } = useAuth();

    const [step, setStep] = useState<Step>('confirm');
    const [countryCode, setCountryCode] = useState('+91');
    const [phoneNumber, setPhoneNumber] = useState(toLocalTenDigit(initialPhoneNumber));
    const [confirmedPhone, setConfirmedPhone] = useState(toLocalTenDigit(initialPhoneNumber));
    const [isEditingPhone, setIsEditingPhone] = useState(false);
    const [loading, setLoading] = useState(false);
    const [sendingOTP, setSendingOTP] = useState(false);
    const [error, setError] = useState('');
    const [resendTimer, setResendTimer] = useState(0);
    const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
    const [recaptchaVerifier, setRecaptchaVerifier] = useState<RecaptchaVerifier | null>(null);

    useEffect(() => {
        const local = toLocalTenDigit(initialPhoneNumber);
        if (local) {
            setPhoneNumber(local);
            setConfirmedPhone(local);
        }
    }, [initialPhoneNumber]);

    useEffect(() => {
        if (isWhatsAppOtpEnabled()) return;

        const initRecaptcha = () => {
            const container = document.getElementById('report-unlock-recaptcha');
            if (!container) {
                setTimeout(initRecaptcha, 100);
                return;
            }
            try {
                const verifier = initializeRecaptcha('report-unlock-recaptcha');
                setRecaptchaVerifier(verifier);
            } catch (err: any) {
                console.error('Error initializing reCAPTCHA:', err);
                setError(err.message || 'Failed to initialize verification. Please refresh.');
            }
        };

        const timeoutId = setTimeout(initRecaptcha, 100);
        return () => {
            clearTimeout(timeoutId);
            if (recaptchaVerifier) {
                try {
                    recaptchaVerifier.clear();
                } catch {
                    // ignore cleanup errors
                }
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (resendTimer <= 0) return;
        const timer = setTimeout(() => setResendTimer((t) => t - 1), 1000);
        return () => clearTimeout(timer);
    }, [resendTimer]);

    const ensureVerifier = async (): Promise<RecaptchaVerifier> => {
        if (recaptchaVerifier) return recaptchaVerifier;
        const container = document.getElementById('report-unlock-recaptcha');
        if (!container) throw new Error('Verification container not found. Please refresh.');
        const verifier = initializeRecaptcha('report-unlock-recaptcha');
        setRecaptchaVerifier(verifier);
        await new Promise((resolve) => setTimeout(resolve, 400));
        return verifier;
    };

    const handleSendOTP = async () => {
        setError('');
        const phoneToUse = isEditingPhone ? phoneNumber : confirmedPhone;
        if (phoneToUse.length < 10) {
            setError('Please enter a valid 10-digit mobile number.');
            return;
        }

        setLoading(true);
        setSendingOTP(true);
        try {
            const fullPhoneNumber = `${countryCode}${phoneToUse}`;

            if (isWhatsAppOtpEnabled()) {
                const sendRes = await fetch('/api/auth/whatsapp-otp/send', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ phoneNumber: fullPhoneNumber }),
                });
                const sendData = await sendRes.json().catch(() => ({}));
                if (!sendRes.ok) throw new Error(sendData.error || 'Failed to send WhatsApp OTP');
            } else {
                const verifier = await ensureVerifier();
                const confirmation = await sendOTP(fullPhoneNumber, verifier);
                setConfirmationResult(confirmation);
            }

            setPhoneNumber(phoneToUse);
            setConfirmedPhone(phoneToUse);
            setIsEditingPhone(false);
            setStep('otp');
            setResendTimer(60);
        } catch (err: any) {
            console.error('Error sending OTP:', err);
            setError(err.message || 'Failed to send OTP. Please try again.');
        } finally {
            setLoading(false);
            setSendingOTP(false);
        }
    };

    const handleResendOTP = async () => {
        if (resendTimer > 0) return;
        setError('');
        setLoading(true);
        try {
            const fullPhoneNumber = `${countryCode}${confirmedPhone}`;

            if (isWhatsAppOtpEnabled()) {
                const sendRes = await fetch('/api/auth/whatsapp-otp/send', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ phoneNumber: fullPhoneNumber }),
                });
                const sendData = await sendRes.json().catch(() => ({}));
                if (!sendRes.ok) throw new Error(sendData.error || 'Failed to resend WhatsApp OTP');
            } else {
                const verifier = await ensureVerifier();
                const confirmation = await sendOTP(fullPhoneNumber, verifier);
                setConfirmationResult(confirmation);
            }

            setResendTimer(60);
        } catch (err: any) {
            setError(err.message || 'Failed to resend OTP. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOTP = async (otp: string) => {
        setError('');
        setLoading(true);
        try {
            const verifiedPhone = `${countryCode}${confirmedPhone}`;

            if (isWhatsAppOtpEnabled()) {
                const response = await fetch('/api/auth/whatsapp-otp/unlock-report', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        phoneNumber: verifiedPhone,
                        code: otp,
                    }),
                });
                const data = await response.json();
                if (!response.ok) {
                    throw new Error(data?.error || 'Failed to unlock report');
                }
                if (data?.user) login(data.user);
            } else {
                if (!confirmationResult) {
                    throw new Error('No OTP session found. Please request a new code.');
                }

                const credential = await verifyOTP(confirmationResult, otp);
                const firebaseUser = credential.user;
                const phone = firebaseUser.phoneNumber || verifiedPhone;

                const response = await fetch('/api/auth/unlock-report', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        firebaseUid: firebaseUser.uid,
                        phoneNumber: phone,
                    }),
                });

                const data = await response.json();
                if (!response.ok) {
                    throw new Error(data?.error || 'Failed to unlock report');
                }
                if (data?.user) login(data.user);
            }

            onUnlocked();
        } catch (err: any) {
            console.error('Error verifying OTP:', err);
            setError(err.message || 'Invalid OTP. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center px-4 py-10" style={{ background: '#FFFFFF' }}>
            <div className="w-full max-w-md">
                <p
                    className="text-center mb-2 font-semibold"
                    style={{
                        fontFamily: 'DM Sans, sans-serif',
                        fontSize: '11px',
                        letterSpacing: '1.5px',
                        textTransform: 'uppercase',
                        color: ORANGE,
                    }}
                >
                    Almost there
                </p>
                <h1
                    className="text-center mb-2"
                    style={{
                        fontFamily: 'DM Serif Display, Georgia, serif',
                        fontSize: 'clamp(28px, 6vw, 36px)',
                        color: BLACK,
                        lineHeight: 1.15,
                    }}
                >
                    {step === 'otp' ? 'Enter OTP to unlock your report' : 'Verify your number to unlock your report'}
                </h1>
                <p
                    className="text-center mb-8"
                    style={{ fontFamily: 'DM Sans, sans-serif', fontSize: '15px', color: GREY, lineHeight: 1.5 }}
                >
                    {step === 'otp'
                        ? `We sent a 6-digit code to ${countryCode} ${maskPhone(confirmedPhone)}.`
                        : userName
                          ? `${userName}, confirm your WhatsApp number and we’ll send an OTP.`
                          : 'Confirm your WhatsApp number and we’ll send an OTP.'}
                </p>

                {sendingOTP && (
                    <div className="flex flex-col items-center justify-center py-10">
                        <div
                            className="animate-spin rounded-full h-10 w-10 border-b-2 mb-4"
                            style={{ borderColor: BLACK }}
                        />
                        <p style={{ fontFamily: 'DM Sans, sans-serif', color: GREY, fontSize: '14px' }}>
                            Sending OTP…
                        </p>
                    </div>
                )}

                {step === 'confirm' && !sendingOTP && (
                    <div className="flex flex-col gap-4">
                        {!isEditingPhone ? (
                            <>
                                <div
                                    className="rounded-lg p-5 text-center"
                                    style={{ background: LIGHT, border: `1px solid ${BORDER}` }}
                                >
                                    <p
                                        className="mb-1"
                                        style={{
                                            fontFamily: 'DM Sans, sans-serif',
                                            fontSize: '12px',
                                            color: GREY,
                                            textTransform: 'uppercase',
                                            letterSpacing: '0.8px',
                                        }}
                                    >
                                        Mobile number
                                    </p>
                                    <p
                                        style={{
                                            fontFamily: 'DM Sans, sans-serif',
                                            fontSize: '22px',
                                            fontWeight: 600,
                                            color: BLACK,
                                        }}
                                    >
                                        {countryCode} {confirmedPhone || '—'}
                                    </p>
                                </div>

                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsEditingPhone(true);
                                            setPhoneNumber(confirmedPhone);
                                            setError('');
                                        }}
                                        disabled={loading}
                                        className="flex-1 py-3 font-semibold transition disabled:opacity-50"
                                        style={{
                                            fontFamily: 'DM Sans, sans-serif',
                                            background: WHITE,
                                            border: `2px solid ${BORDER}`,
                                            borderRadius: '6px',
                                            color: BLACK,
                                        }}
                                    >
                                        Edit number
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleSendOTP}
                                        disabled={loading || confirmedPhone.length < 10}
                                        className="flex-1 py-3 font-semibold text-white transition disabled:opacity-50"
                                        style={{
                                            fontFamily: 'DM Sans, sans-serif',
                                            background: BLACK,
                                            borderRadius: '6px',
                                        }}
                                    >
                                        Send OTP
                                    </button>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="flex gap-2">
                                    <CountryCodeDropdown
                                        value={countryCode}
                                        onChange={setCountryCode}
                                        disabled={loading}
                                        options={[
                                            { value: '+91', label: '+91' },
                                            { value: '+1', label: '+1' },
                                            { value: '+44', label: '+44' },
                                            { value: '+61', label: '+61' },
                                        ]}
                                    />
                                    <input
                                        type="tel"
                                        inputMode="numeric"
                                        placeholder="10-digit mobile"
                                        value={phoneNumber}
                                        onChange={(e) => setPhoneNumber(digitsOnly(e.target.value).slice(0, 10))}
                                        maxLength={10}
                                        disabled={loading}
                                        autoFocus
                                        className="flex-1 min-w-0 px-4 py-3 focus:outline-none"
                                        style={{
                                            fontFamily: 'DM Sans, sans-serif',
                                            border: `2px solid ${BORDER}`,
                                            borderRadius: '6px',
                                        }}
                                    />
                                </div>

                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsEditingPhone(false);
                                            setPhoneNumber(confirmedPhone);
                                            setError('');
                                        }}
                                        disabled={loading}
                                        className="flex-1 py-3 font-semibold transition disabled:opacity-50"
                                        style={{
                                            fontFamily: 'DM Sans, sans-serif',
                                            background: WHITE,
                                            border: `2px solid ${BORDER}`,
                                            borderRadius: '6px',
                                            color: BLACK,
                                        }}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleSendOTP}
                                        disabled={loading || phoneNumber.length < 10}
                                        className="flex-1 py-3 font-semibold text-white transition disabled:opacity-50"
                                        style={{
                                            fontFamily: 'DM Sans, sans-serif',
                                            background: BLACK,
                                            borderRadius: '6px',
                                        }}
                                    >
                                        Send OTP
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                )}

                {step === 'otp' && !sendingOTP && (
                    <div className="flex flex-col gap-5">
                        <OTPInput length={6} onComplete={handleVerifyOTP} disabled={loading} />

                        <button
                            type="button"
                            onClick={() => {
                                setStep('confirm');
                                setIsEditingPhone(true);
                                setPhoneNumber(confirmedPhone);
                                setError('');
                                setConfirmationResult(null);
                            }}
                            disabled={loading}
                            className="text-center text-sm font-semibold disabled:opacity-50"
                            style={{ fontFamily: 'DM Sans, sans-serif', color: ORANGE }}
                        >
                            Edit number
                        </button>

                        <div className="text-center">
                            {resendTimer > 0 ? (
                                <p style={{ fontFamily: 'DM Sans, sans-serif', fontSize: '13px', color: GREY }}>
                                    Resend OTP in {resendTimer}s
                                </p>
                            ) : (
                                <button
                                    type="button"
                                    onClick={handleResendOTP}
                                    disabled={loading}
                                    className="text-sm font-semibold disabled:opacity-50"
                                    style={{ fontFamily: 'DM Sans, sans-serif', color: BLACK }}
                                >
                                    Resend OTP
                                </button>
                            )}
                        </div>

                        {loading && (
                            <p
                                className="text-center text-sm"
                                style={{ fontFamily: 'DM Sans, sans-serif', color: GREY }}
                            >
                                Unlocking your report…
                            </p>
                        )}
                    </div>
                )}

                {error && (
                    <p
                        className="mt-4 text-center text-sm"
                        style={{ fontFamily: 'DM Sans, sans-serif', color: '#C0392B' }}
                    >
                        {error}
                    </p>
                )}

                <div id="report-unlock-recaptcha" className="hidden" />
            </div>
        </div>
    );
}

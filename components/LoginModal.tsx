'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { RecaptchaVerifier, ConfirmationResult } from 'firebase/auth';
import { initializeRecaptcha, sendOTP, verifyOTP } from '@/lib/firebase/auth';
import { useAuth } from '@/contexts/AuthContext';
import OTPInput from './OTPInput';
import CountryCodeDropdown from './CountryCodeDropdown';
import { X } from 'lucide-react';
import { toTenDigitMobile } from '@/lib/phone/indianMobile';
import { PLAN_THANK_YOU_PATH } from '@/lib/quiz/quizParts';

/** Client-side channel switch — set NEXT_PUBLIC_AUTH_OTP_PROVIDER=firebase to revert to SMS. */
function isWhatsAppOtpEnabled(): boolean {
    const provider = (process.env.NEXT_PUBLIC_AUTH_OTP_PROVIDER || 'whatsapp').toLowerCase();
    return provider !== 'firebase';
}

interface LoginModalProps {
    isOpen: boolean;
    onClose: () => void;
    redirectPath?: string;
    initialPhoneNumber?: string;
}

export default function LoginModal({ isOpen, onClose, redirectPath, initialPhoneNumber }: LoginModalProps) {
    const [step, setStep] = useState<'phone' | 'confirm' | 'otp'>('phone');
    const [isRegister, setIsRegister] = useState(false);
    const [name, setName] = useState('');
    const [phoneNumber, setPhoneNumber] = useState(initialPhoneNumber || '');
    const [countryCode, setCountryCode] = useState('+91');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
    const [recaptchaVerifier, setRecaptchaVerifier] = useState<RecaptchaVerifier | null>(null);
    const [resendTimer, setResendTimer] = useState(0);
    const [userName, setUserName] = useState('');
    const [sendingOTP, setSendingOTP] = useState(false);
    const [nameFromQuiz, setNameFromQuiz] = useState(false);
    const [isEditingPhone, setIsEditingPhone] = useState(false);
    const [confirmedPhoneNumber, setConfirmedPhoneNumber] = useState('');

    const router = useRouter();
    const { login } = useAuth();

    const ipdStateAllowsDashboard = (state: string | null | undefined) =>
        !!state && ['DOCTOR_APPROVED', 'ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW', 'PAUSED', 'TERMINATED'].includes(state);

    const resolvePostLoginRoute = async (): Promise<string | null> => {
        try {
            const ipdRes = await fetch('/api/ipd/status');
            if (ipdRes.ok) {
                const ipd = await ipdRes.json();
                const state = ipd?.state as string | undefined;

                if (ipdStateAllowsDashboard(state)) return '/dashboard';
            }

            // No IPD found yet: only route to waiting if any questionnaire progress exists.
            const dashboardRes = await fetch('/api/dashboard');
            if (dashboardRes.ok) {
                const dash = await dashboardRes.json();
                if (dash?.allowsDashboard) return '/dashboard';

                const quizResponses = (dash?.quizResponses || {}) as Record<string, unknown>;
                const hasPrimaryQuizData = Object.keys(quizResponses).length > 0;
                const quizProgress = quizResponses.__lifestyle_progress__ as
                    | { completed?: boolean }
                    | undefined;
                const hasCompletedPrimaryQuiz =
                    Boolean(quizProgress?.completed) || Boolean(dash?.hasPrimaryReport) || Boolean(dash?.quizSubmitted);
                const bloodWorkDone =
                    Boolean(dash?.bloodLab?.locked) || Boolean(dash?.bloodTest?.isCompleted);

                // If lifestyle quiz is in progress/incomplete, always resume it first.
                if (hasPrimaryQuizData && !hasCompletedPrimaryQuiz) {
                    return '/quiz';
                }

                // Package flow: the thank-you page owns the blood step, not the old funnel.
                if (dash?.bloodStep?.paid && !dash?.bloodStep?.ready) {
                    return PLAN_THANK_YOU_PATH;
                }

                if (hasCompletedPrimaryQuiz && bloodWorkDone) {
                    return '/funnel/48h';
                }

                if (hasCompletedPrimaryQuiz) {
                    return '/funnel/blood-report';
                }
            }
        } catch (e) {
            console.error('Error resolving post-login route:', e);
        }

        return null;
    };

    // Get name from quiz responses when modal opens
    useEffect(() => {
        if (isOpen) {
            const savedResponses = localStorage.getItem('quiz_responses');
            if (savedResponses) {
                try {
                    const responses = JSON.parse(savedResponses);
                    if (responses.name) {
                        setName(responses.name);
                        setUserName(responses.name);
                        setNameFromQuiz(true);
                    } else {
                        setNameFromQuiz(false);
                    }
                } catch (error) {
                    console.error('Error parsing quiz responses:', error);
                    setNameFromQuiz(false);
                }
            } else {
                setNameFromQuiz(false);
            }
            
            // If initial phone number is provided, show confirmation step
            if (initialPhoneNumber) {
                setPhoneNumber(toTenDigitMobile(initialPhoneNumber));
                setConfirmedPhoneNumber(toTenDigitMobile(initialPhoneNumber));
                setStep('confirm');
                setIsEditingPhone(false);
            } else {
                setStep('phone');
            }
        }
    }, [isOpen, initialPhoneNumber]);

    useEffect(() => {
        // reCAPTCHA is only needed for Firebase SMS OTP.
        if (!isOpen || isWhatsAppOtpEnabled()) return;

        let cancelled = false;
        let verifier: RecaptchaVerifier | null = null;
        let retryTimer: ReturnType<typeof setTimeout> | null = null;

        const initRecaptcha = () => {
            if (cancelled) return;
            const container = document.getElementById('recaptcha-container');
            if (!container) {
                retryTimer = setTimeout(initRecaptcha, 100);
                return;
            }
            try {
                verifier = initializeRecaptcha('recaptcha-container');
                setRecaptchaVerifier(verifier);
            } catch (error: any) {
                console.error('Error initializing reCAPTCHA:', error);
                setError(error.message || 'Failed to initialize reCAPTCHA. Please refresh the page.');
            }
        };

        const timeoutId = setTimeout(initRecaptcha, 100);

        return () => {
            cancelled = true;
            clearTimeout(timeoutId);
            if (retryTimer) clearTimeout(retryTimer);
            if (verifier) {
                try {
                    verifier.clear();
                } catch (error) {
                    console.error('Error clearing reCAPTCHA:', error);
                }
            }
            setRecaptchaVerifier(null);
        };
    }, [isOpen]);

    useEffect(() => {
        if (resendTimer > 0) {
            const timer = setTimeout(() => setResendTimer(resendTimer - 1), 1000);
            return () => clearTimeout(timer);
        }
    }, [resendTimer]);

    // Handle phone confirmation and send OTP
    const handleConfirmAndSendOTP = async () => {
        setError('');
        setLoading(true);
        setSendingOTP(true);

        try {
            const phoneToUse = isEditingPhone ? phoneNumber : confirmedPhoneNumber;
            const fullPhoneNumber = `${countryCode}${phoneToUse}`;

            // If phone number was edited, update it in localStorage quiz responses
            if (isEditingPhone && phoneToUse !== confirmedPhoneNumber) {
                const savedResponses = localStorage.getItem('quiz_responses');
                if (savedResponses) {
                    try {
                        const responses = JSON.parse(savedResponses);
                        responses.whatsapp = fullPhoneNumber;
                        localStorage.setItem('quiz_responses', JSON.stringify(responses));
                    } catch (error) {
                        console.error('Error updating phone in quiz responses:', error);
                    }
                }
            }

            // Check if phone exists - if not, it's a new registration
            const checkResponse = await fetch('/api/auth/check-phone', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phoneNumber: fullPhoneNumber }),
            });
            const { exists } = await checkResponse.json();
            setIsRegister(!exists);

            // Update phone number state
            setPhoneNumber(phoneToUse);
            setConfirmedPhoneNumber(phoneToUse);

            if (isWhatsAppOtpEnabled()) {
                const sendRes = await fetch('/api/auth/whatsapp-otp/send', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ phoneNumber: fullPhoneNumber }),
                });
                const sendData = await sendRes.json().catch(() => ({}));
                if (!sendRes.ok) throw new Error(sendData.error || 'Failed to send WhatsApp OTP');
            } else {
                let verifier = recaptchaVerifier;
                if (!verifier) {
                    const container = document.getElementById('recaptcha-container');
                    if (!container) throw new Error('reCAPTCHA container not found');
                    verifier = initializeRecaptcha('recaptcha-container');
                    setRecaptchaVerifier(verifier);
                    await new Promise((resolve) => setTimeout(resolve, 500));
                }
                const confirmation = await sendOTP(fullPhoneNumber, verifier!);
                setConfirmationResult(confirmation);
            }

            setStep('otp');
            setResendTimer(60);
            setIsEditingPhone(false);
        } catch (error: any) {
            console.error('Error sending OTP:', error);
            setError(error.message || 'Failed to send OTP. Please try again.');
        } finally {
            setLoading(false);
            setSendingOTP(false);
        }
    };

    const handleSendOTP = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            const fullPhoneNumber = `${countryCode}${phoneNumber}`;

            // Check if phone number exists in database
            const checkResponse = await fetch('/api/auth/check-phone', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phoneNumber: fullPhoneNumber }),
            });

            const { exists } = await checkResponse.json();

            // Validate based on mode
            if (isRegister && exists) {
                setError('Phone number already registered. Please use Login instead.');
                setLoading(false);
                return;
            }

            if (!isRegister && !exists) {
                setError('Phone number not registered. Please use Register to create an account.');
                setLoading(false);
                return;
            }

            if (isWhatsAppOtpEnabled()) {
                const sendRes = await fetch('/api/auth/whatsapp-otp/send', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ phoneNumber: fullPhoneNumber }),
                });
                const sendData = await sendRes.json().catch(() => ({}));
                if (!sendRes.ok) throw new Error(sendData.error || 'Failed to send WhatsApp OTP');
            } else {
                let verifier = recaptchaVerifier;
                if (!verifier) {
                    try {
                        const container = document.getElementById('recaptcha-container');
                        if (!container) {
                            throw new Error('reCAPTCHA container not found. Please refresh the page.');
                        }
                        verifier = initializeRecaptcha('recaptcha-container');
                        setRecaptchaVerifier(verifier);
                        await new Promise((resolve) => setTimeout(resolve, 500));
                    } catch (initError: any) {
                        throw new Error(
                            initError.message ||
                                'Failed to initialize reCAPTCHA. Please refresh the page.',
                        );
                    }
                }
                const confirmation = await sendOTP(fullPhoneNumber, verifier!);
                setConfirmationResult(confirmation);
            }

            setStep('otp');
            setResendTimer(60);
        } catch (error: any) {
            setError(error.message || 'Failed to send OTP. Please try again.');
            console.error('Error sending OTP:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOTP = async (otp: string) => {
        setError('');
        setLoading(true);

        try {
            const fullPhoneNumber = `${countryCode}${phoneNumber}`;
            const savedResponses = localStorage.getItem('quiz_responses');
            const quizCompleted = localStorage.getItem('quiz_completed');

            let finalUserName = userName || name;
            if (savedResponses) {
                try {
                    const responses = JSON.parse(savedResponses);
                    if (responses.name) {
                        finalUserName = responses.name;
                    }
                } catch (error) {
                    console.error('Error parsing quiz responses for name:', error);
                }
            }

            if (isRegister && !finalUserName) {
                finalUserName = fullPhoneNumber || 'User';
            }

            let data: { user: any };
            let verifiedPhone = fullPhoneNumber;

            if (isWhatsAppOtpEnabled()) {
                const response = await fetch('/api/auth/whatsapp-otp/verify', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        phoneNumber: fullPhoneNumber,
                        code: otp,
                        name: isRegister ? finalUserName : undefined,
                    }),
                });
                if (!response.ok) {
                    const errorData = await response.json().catch(() => ({}));
                    throw new Error(errorData.error || 'Failed to verify OTP');
                }
                data = await response.json();
                verifiedPhone = data.user?.phoneNumber || fullPhoneNumber;
            } else {
                if (!confirmationResult) {
                    throw new Error('No confirmation result');
                }

                const userCredential = await verifyOTP(confirmationResult, otp);
                const firebaseUser = userCredential.user;
                verifiedPhone = firebaseUser.phoneNumber || fullPhoneNumber;

                if (isRegister && !(userName || name) && !finalUserName) {
                    finalUserName = firebaseUser.phoneNumber || 'User';
                }

                const response = await fetch('/api/auth/verify-otp', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        firebaseUid: firebaseUser.uid,
                        phoneNumber: verifiedPhone,
                        name: isRegister ? finalUserName : undefined,
                    }),
                });

                if (!response.ok) {
                    const errorData = await response.json();
                    throw new Error(errorData.error || 'Failed to create session');
                }

                data = await response.json();
            }

            login(data.user);

            // If coming from quiz complete, save quiz data
            
            if (savedResponses && quizCompleted === 'true') {
                try {
                    const responses = JSON.parse(savedResponses);
                    
                    // Save all responses to backend
                    for (const [questionId, answer] of Object.entries(responses)) {
                        await fetch('/api/quiz/save', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                section: 'lifestyle',
                                questionId,
                                answer,
                            }),
                        });
                    }

                    // Submit quiz to generate report
                    const submitResponse = await fetch('/api/quiz/submit', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                    });

                    if (submitResponse.ok) {
                        // Wait a bit to ensure report is fully generated
                        await new Promise(resolve => setTimeout(resolve, 1000));
                        
                        // Send PDF report to WhatsApp
                        try {
                            const reportLink = `${window.location.origin}/api/report/download`;
                            const reportUserName = responses.name || data.user?.name || finalUserName || 'User';
                            const phoneNum = verifiedPhone || responses.whatsapp || data.user?.phoneNumber;
                            
                            if (phoneNum) {
                                await fetch('/api/whatsapp/send-report', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                        phoneNumber: phoneNum,
                                        reportLink,
                                        userName: reportUserName,
                                    }),
                                });
                            }
                        } catch (error) {
                            console.error('Error sending WhatsApp message:', error);
                            // Don't fail the flow if WhatsApp fails
                        }

                        // Clear localStorage after successful sync
                        localStorage.removeItem('quiz_responses');
                        localStorage.removeItem('quiz_completed');
                        
                        // Close modal
                        onClose();

                        // Redirect to welcome screen after quiz completion
                        router.push('/report/welcome');
                    } else {
                        console.error('Failed to submit quiz after sync');
                        setLoading(false);
                    }
            } catch (error) {
                console.error('Error saving quiz data:', error);
                // Still redirect even if there's an error
                onClose();
                if (savedResponses && quizCompleted === 'true') {
                    router.push('/report/welcome');
                } else {
                    setLoading(false);
                }
            }
        } else {
            // Close modal
            onClose();

            // Redirect to explicit path if provided; otherwise route by user progress.
            if (redirectPath) {
                router.push(redirectPath);
            } else {
                const nextPath = await resolvePostLoginRoute();
                if (nextPath) router.push(nextPath);
            }
        }

        } catch (error: any) {
            setError(error.message || 'Invalid OTP. Please try again.');
            console.error('Error verifying OTP:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleResendOTP = async () => {
        if (resendTimer > 0) return;

        setError('');
        setLoading(true);

        try {
            const fullPhoneNumber = `${countryCode}${phoneNumber}`;

            if (isWhatsAppOtpEnabled()) {
                const sendRes = await fetch('/api/auth/whatsapp-otp/send', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ phoneNumber: fullPhoneNumber }),
                });
                const sendData = await sendRes.json().catch(() => ({}));
                if (!sendRes.ok) throw new Error(sendData.error || 'Failed to resend WhatsApp OTP');
            } else {
                let verifier = recaptchaVerifier;
                if (!verifier) {
                    try {
                        const container = document.getElementById('recaptcha-container');
                        if (!container) {
                            throw new Error('reCAPTCHA container not found. Please refresh the page.');
                        }
                        verifier = initializeRecaptcha('recaptcha-container');
                        setRecaptchaVerifier(verifier);
                        await new Promise((resolve) => setTimeout(resolve, 500));
                    } catch (initError: any) {
                        throw new Error(
                            initError.message ||
                                'Failed to initialize reCAPTCHA. Please refresh the page.',
                        );
                    }
                }

                const confirmation = await sendOTP(fullPhoneNumber, verifier!);
                setConfirmationResult(confirmation);
            }

            setResendTimer(60);
        } catch (error: any) {
            setError(error.message || 'Failed to resend OTP. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleClose = () => {
        // Don't allow closing when on OTP step
        if (step === 'otp') {
            return;
        }

        setStep('phone');
        setPhoneNumber('');
        setName('');
        setUserName('');
        setNameFromQuiz(false);
        setIsRegister(false);
        setError('');
        setConfirmationResult(null);
        setIsEditingPhone(false);
        setConfirmedPhoneNumber('');

        // Clean up reCAPTCHA
        if (recaptchaVerifier) {
            try {
                recaptchaVerifier.clear();
            } catch (error) {
                console.error('Error clearing reCAPTCHA:', error);
            }
            setRecaptchaVerifier(null);
        }

        onClose();
    };

    if (!isOpen) return null;

    // Prevent closing modal when on OTP step
    const canClose = step === 'phone' || step === 'confirm';

    return (
        <div
            className="modal-overlay fixed inset-0 bg-[rgba(26,26,24,0.55)] backdrop-blur-sm flex justify-center items-center z-[2000]"
            onClick={(e) => {
                if (canClose && e.target === e.currentTarget) handleClose();
            }}
        >
            <div className="modal-card w-full max-w-md rounded-2xl md:rounded-3xl p-4 sm:p-6 md:p-8 shadow-2xl relative mx-4 border" style={{ background: '#fdfbf7', borderColor: '#d8d1c2' }}>
                {/* Close Button - Only show when not on OTP step and not sending */}
                {canClose && !sendingOTP && (
                <button
                    onClick={handleClose}
                    className="absolute top-3 right-3 md:top-4 md:right-4 text-[#6b7f71] hover:text-[#1c2b1f] transition p-1"
                    aria-label="Close"
                >
                    <X size={20} className="md:w-6 md:h-6" />
                </button>
                )}

                {/* Loading State - Show when sending OTP */}
                {sendingOTP && (step === 'phone' || step === 'confirm') && (
                    <div className="flex flex-col items-center justify-center py-8 md:py-12">
                        <div className="animate-spin rounded-full h-10 w-10 md:h-12 md:w-12 border-b-2 border-[#1e4a30] mb-3 md:mb-4"></div>
                        <p className="text-sm md:text-base text-[#3d5244] text-center px-2">
                            Sending OTP to your WhatsApp...
                        </p>
                    </div>
                )}

                {/* Phone Confirmation Step - Show when initial phone number is provided */}
                {step === 'confirm' && !sendingOTP && (
                    <div className="flex flex-col gap-3 md:gap-4">
                        <h2 className="text-center text-xl md:text-2xl font-bold mb-2 text-[#1c2b1f]">
                            Confirm Your Phone Number
                        </h2>
                        <p className="text-center text-xs md:text-sm text-[#6b7f71] mb-3 md:mb-4">
                            We&apos;ll send an OTP to this number to verify your account
                        </p>

                        {!isEditingPhone ? (
                            <>
                                <div className="rounded-xl p-4 md:p-6 text-center border-2" style={{ background: '#efebe1', borderColor: '#d8d1c2' }}>
                                    <p className="text-xs md:text-sm text-[#6b7f71] mb-2">Phone Number</p>
                                    <p className="text-lg md:text-xl font-bold text-[#1c2b1f]">
                                        {countryCode} {confirmedPhoneNumber}
                                    </p>
                                </div>

                                <div className="flex gap-2">
                                    <button
                                        onClick={() => setIsEditingPhone(true)}
                                        className="flex-1 py-2.5 md:py-3 bg-white border-2 border-slate-300 text-slate-700 rounded-xl font-semibold hover:bg-slate-50 transition-colors text-sm md:text-base"
                                        disabled={loading}
                                    >
                                        Edit
                                    </button>
                                    <button
                                        onClick={handleConfirmAndSendOTP}
                                        disabled={loading}
                                        className="flex-1 py-2.5 md:py-3 text-white rounded-xl font-semibold shadow-lg hover:shadow-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed text-sm md:text-base"
                                        style={{ background: '#1e4a30' }}
                                    >
                                        Continue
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
                                        placeholder="Phone Number"
                                        value={phoneNumber}
                                        onChange={(e) => setPhoneNumber(toTenDigitMobile(e.target.value))}
                                        className="flex-1 min-w-0 px-3 md:px-4 py-2.5 md:py-3 border-2 border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 text-sm md:text-base"
                                        maxLength={10}
                                        disabled={loading}
                                        autoFocus
                                    />
                                </div>

                                {error && (
                                    <p className="text-red-500 text-sm text-center">{error}</p>
                                )}

                                <div className="flex gap-2">
                                    <button
                                        onClick={() => {
                                            setIsEditingPhone(false);
                                            setPhoneNumber(confirmedPhoneNumber);
                                            setError('');
                                        }}
                                        className="flex-1 py-2.5 md:py-3 bg-white border-2 border-slate-300 text-slate-700 rounded-xl font-semibold hover:bg-slate-50 transition-colors text-sm md:text-base"
                                        disabled={loading}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        onClick={handleConfirmAndSendOTP}
                                        disabled={loading || phoneNumber.length < 10}
                                        className="flex-1 py-2.5 md:py-3 text-white rounded-xl font-semibold shadow-lg hover:shadow-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed text-sm md:text-base"
                                        style={{ background: '#1e4a30' }}
                                    >
                                        Continue
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                )}

                {/* Phone Number Step - Only show if no initial phone number */}
                {step === 'phone' && !sendingOTP && !initialPhoneNumber && (
                    <form onSubmit={handleSendOTP} className="flex flex-col gap-3 md:gap-4">
                        <h2 className="text-center text-xl md:text-2xl font-bold mb-2 text-[#1c2b1f]">
                            {isRegister ? 'Create Account' : 'Welcome Back'}
                        </h2>
                        <p className="text-center text-xs md:text-sm text-[#6b7f71] mb-3 md:mb-4">
                            {isRegister ? 'Register to get started' : 'Login to continue'}
                        </p>

                        {/* Name Input - Only for Registration */}
                        {isRegister && (
                            <input
                                type="text"
                                placeholder="Full Name"
                                value={name}
                                onChange={(e) => {
                                    setName(e.target.value);
                                    setNameFromQuiz(false); // User is editing, so it's no longer from quiz
                                }}
                                className="w-full px-3 md:px-4 py-2.5 md:py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500 text-sm md:text-base"
                                required
                                disabled={loading}
                            />
                        )}

                        {/* Phone Number Input */}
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
                                placeholder="Phone Number"
                                value={phoneNumber}
                                onChange={(e) => setPhoneNumber(toTenDigitMobile(e.target.value))}
                                className="flex-1 min-w-0 px-3 md:px-4 py-2.5 md:py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500 text-sm md:text-base"
                                required
                                maxLength={10}
                                disabled={loading}
                            />
                        </div>

                        {error && (
                            <p className="text-red-500 text-sm text-center">{error}</p>
                        )}

                        <button
                            type="submit"
                            disabled={loading || phoneNumber.length < 10 || (isRegister && !name.trim())}
                            className="btn-primary w-full py-2.5 md:py-3 text-white rounded-full font-semibold shadow-lg disabled:opacity-50 disabled:cursor-not-allowed text-sm md:text-base"
                            style={{ background: '#1e4a30' }}
                        >
                            {loading ? 'Sending OTP...' : 'Send OTP'}
                        </button>

                        {/* Login/Register Toggle */}
                        <p className="text-center text-xs md:text-sm text-[#6b7f71]">
                            {isRegister ? (
                                <>
                                    Already have an account?{' '}
                                    <span
                                        onClick={() => setIsRegister(false)}
                                        className="text-[#1e4a30] font-semibold cursor-pointer hover:underline"
                                    >
                                        Login
                                    </span>
                                </>
                            ) : (
                                <>
                                    Don&apos;t have an account?{' '}
                                    <span
                                        onClick={() => setIsRegister(true)}
                                        className="text-[#1e4a30] font-semibold cursor-pointer hover:underline"
                                    >
                                        Register
                                    </span>
                                </>
                            )}
                        </p>

                        <p className="text-[10px] md:text-xs text-center text-slate-500 mt-2">
                            By continuing, you agree to our Terms of Service and Privacy Policy
                        </p>
                    </form>
                )}

                {/* OTP Verification Step */}
                {step === 'otp' && (
                    <div className="flex flex-col gap-3 md:gap-4">
                        <h2 className="text-center text-lg md:text-2xl font-bold mb-2 text-[#1c2b1f]">
                            Hey {userName || name || 'there'}, please enter OTP received
                        </h2>

                        <OTPInput
                            length={6}
                            onComplete={handleVerifyOTP}
                            disabled={loading}
                        />

                        {error && (
                            <p className="text-red-500 text-sm text-center">{error}</p>
                        )}

                        <div className="text-center mt-3 md:mt-4">
                            {resendTimer > 0 ? (
                                <p className="text-xs md:text-sm text-[#6b7f71]">
                                    Resend OTP in {resendTimer}s
                                </p>
                            ) : (
                                <button
                                    onClick={handleResendOTP}
                                    disabled={loading}
                                    className="text-xs md:text-sm text-[#1e4a30] font-semibold hover:underline disabled:opacity-50"
                                >
                                    Resend OTP
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {/* reCAPTCHA Container - Must be present in DOM */}
                <div id="recaptcha-container" className="hidden"></div>
            </div>
        </div>
    );
}

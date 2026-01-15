'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { RecaptchaVerifier, ConfirmationResult } from 'firebase/auth';
import { initializeRecaptcha, sendOTP, verifyOTP } from '@/lib/firebase/auth';
import { useAuth } from '@/contexts/AuthContext';
import OTPInput from './OTPInput';
import { X } from 'lucide-react';

interface LoginModalProps {
    isOpen: boolean;
    onClose: () => void;
    redirectPath?: string;
    initialPhoneNumber?: string;
}

export default function LoginModal({ isOpen, onClose, redirectPath, initialPhoneNumber }: LoginModalProps) {
    const [step, setStep] = useState<'phone' | 'otp'>('phone');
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

    const router = useRouter();
    const { login } = useAuth();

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
                    }
                } catch (error) {
                    console.error('Error parsing quiz responses:', error);
                }
            }
        }
    }, [isOpen]);

    useEffect(() => {
        if (isOpen && !recaptchaVerifier) {
            try {
                const verifier = initializeRecaptcha('recaptcha-container');
                setRecaptchaVerifier(verifier);
            } catch (error) {
                console.error('Error initializing reCAPTCHA:', error);
            }
        }

        // Cleanup when modal closes
        return () => {
            if (!isOpen && recaptchaVerifier) {
                try {
                    recaptchaVerifier.clear();
                } catch (error) {
                    console.error('Error clearing reCAPTCHA:', error);
                }
                setRecaptchaVerifier(null);
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]); // recaptchaVerifier intentionally excluded to avoid infinite loop

    useEffect(() => {
        if (resendTimer > 0) {
            const timer = setTimeout(() => setResendTimer(resendTimer - 1), 1000);
            return () => clearTimeout(timer);
        }
    }, [resendTimer]);

    // Auto-send OTP if initial phone number is provided
    useEffect(() => {
        if (isOpen && initialPhoneNumber && recaptchaVerifier && step === 'phone' && !confirmationResult && !sendingOTP) {
            const autoSendOTP = async () => {
                try {
                    setSendingOTP(true);
                    setLoading(true);
                    const fullPhoneNumber = initialPhoneNumber.startsWith('+') 
                        ? initialPhoneNumber 
                        : `${countryCode}${initialPhoneNumber}`;
                    
                    // Check if phone exists - if not, it's a new registration
                    const checkResponse = await fetch('/api/auth/check-phone', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ phoneNumber: fullPhoneNumber }),
                    });
                    const { exists } = await checkResponse.json();
                    setIsRegister(!exists);

                    // Set phone number for display
                    setPhoneNumber(initialPhoneNumber.replace(/\D/g, ''));

                    const confirmation = await sendOTP(fullPhoneNumber, recaptchaVerifier);
                    setConfirmationResult(confirmation);
                    setStep('otp');
                    setResendTimer(60);
                } catch (error: any) {
                    console.error('Error auto-sending OTP:', error);
                    setError(error.message || 'Failed to send OTP automatically');
                } finally {
                    setLoading(false);
                    setSendingOTP(false);
                }
            };
            autoSendOTP();
        }
    }, [isOpen, initialPhoneNumber, recaptchaVerifier, step, countryCode, confirmationResult, sendingOTP]);

    const handleSendOTP = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            if (!recaptchaVerifier) {
                throw new Error('reCAPTCHA not initialized');
            }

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

            // Proceed with OTP
            const confirmation = await sendOTP(fullPhoneNumber, recaptchaVerifier);
            setConfirmationResult(confirmation);
            setStep('otp');
            setResendTimer(60); // 60 seconds cooldown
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
            if (!confirmationResult) {
                throw new Error('No confirmation result');
            }

            // Verify OTP with Firebase
            const userCredential = await verifyOTP(confirmationResult, otp);
            const firebaseUser = userCredential.user;

            // Get quiz data from localStorage (used for both name extraction and quiz sync)
            const savedResponses = localStorage.getItem('quiz_responses');
            const quizCompleted = localStorage.getItem('quiz_completed');
            
            // Get name from quiz responses or state (always use quiz name for new registrations)
            let finalUserName = userName || name;
            if (savedResponses) {
                try {
                    const responses = JSON.parse(savedResponses);
                    if (responses.name) {
                        finalUserName = responses.name; // Always use name from quiz for registration
                    }
                } catch (error) {
                    console.error('Error parsing quiz responses for name:', error);
                }
            }
            
            // If registering and no name found, use phone number as fallback
            if (isRegister && !finalUserName) {
                finalUserName = firebaseUser.phoneNumber || 'User';
            }

            // Create/update user in database and create session
            const response = await fetch('/api/auth/verify-otp', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    firebaseUid: firebaseUser.uid,
                    phoneNumber: firebaseUser.phoneNumber,
                    name: isRegister ? finalUserName : undefined, // Only send name if registering
                }),
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || 'Failed to create session');
            }

            const data = await response.json();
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
                            const phoneNum = firebaseUser.phoneNumber || responses.whatsapp || data.user?.phoneNumber;
                            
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

            // Redirect to the specified path if provided
            if (redirectPath) {
                router.push(redirectPath);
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
            if (!recaptchaVerifier) {
                throw new Error('reCAPTCHA not initialized');
            }

            const fullPhoneNumber = `${countryCode}${phoneNumber}`;
            const confirmation = await sendOTP(fullPhoneNumber, recaptchaVerifier);
            setConfirmationResult(confirmation);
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
        setIsRegister(false);
        setError('');
        setConfirmationResult(null);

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
    const canClose = step === 'phone';

    return (
        <div
            className="modal-overlay fixed inset-0 bg-slate-900/55 backdrop-blur-sm flex justify-center items-center z-[2000]"
            onClick={(e) => {
                if (canClose && e.target === e.currentTarget) handleClose();
            }}
        >
            <div className="modal-card w-full max-w-md bg-white rounded-3xl p-8 shadow-2xl relative">
                {/* Close Button - Only show when not on OTP step and not auto-sending */}
                {canClose && !sendingOTP && (
                <button
                    onClick={handleClose}
                    className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 transition"
                >
                    <X size={24} />
                </button>
                )}

                {/* Loading State - Show when auto-sending OTP */}
                {sendingOTP && step === 'phone' && (
                    <div className="flex flex-col items-center justify-center py-12">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-500 mb-4"></div>
                        <p className="text-slate-600 text-center">
                            Sending OTP to your WhatsApp...
                        </p>
                    </div>
                )}

                {/* Phone Number Step - Only show if not auto-sending and no initial phone number */}
                {step === 'phone' && !sendingOTP && !initialPhoneNumber && (
                    <form onSubmit={handleSendOTP} className="flex flex-col gap-4">
                        <h2 className="text-center text-2xl font-bold mb-2 text-slate-900">
                            {isRegister ? 'Create Account' : 'Welcome Back'}
                        </h2>
                        <p className="text-center text-sm text-slate-600 mb-4">
                            {isRegister ? 'Register to get started' : 'Login to continue'}
                        </p>

                        {/* Name Input - Only for Registration and if name not from quiz */}
                        {isRegister && !name && (
                            <input
                                type="text"
                                placeholder="Full Name"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                className="p-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                                required
                                disabled={loading}
                            />
                        )}

                        {/* Phone Number Input */}
                        <div className="flex gap-2">
                            <select
                                value={countryCode}
                                onChange={(e) => setCountryCode(e.target.value)}
                                className="w-24 p-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
                                disabled={loading}
                            >
                                <option value="+91">+91</option>
                                <option value="+1">+1</option>
                                <option value="+44">+44</option>
                                <option value="+61">+61</option>
                            </select>
                            <input
                                type="tel"
                                placeholder="Phone Number"
                                value={phoneNumber}
                                onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, ''))}
                                className="flex-1 p-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500"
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
                            disabled={loading || phoneNumber.length < 10 || (isRegister && !name.trim() && !userName)}
                            className="btn-primary w-full py-3 bg-gradient-to-r from-cyan-500 to-blue-500 text-white rounded-full font-semibold shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {loading ? 'Sending OTP...' : 'Send OTP'}
                        </button>

                        {/* Login/Register Toggle */}
                        <p className="text-center text-sm text-slate-600">
                            {isRegister ? (
                                <>
                                    Already have an account?{' '}
                                    <span
                                        onClick={() => setIsRegister(false)}
                                        className="text-cyan-500 font-semibold cursor-pointer hover:underline"
                                    >
                                        Login
                                    </span>
                                </>
                            ) : (
                                <>
                                    Don't have an account?{' '}
                                    <span
                                        onClick={() => setIsRegister(true)}
                                        className="text-cyan-500 font-semibold cursor-pointer hover:underline"
                                    >
                                        Register
                                    </span>
                                </>
                            )}
                        </p>

                        <p className="text-xs text-center text-slate-500 mt-2">
                            By continuing, you agree to our Terms of Service and Privacy Policy
                        </p>
                    </form>
                )}

                {/* OTP Verification Step */}
                {step === 'otp' && (
                    <div className="flex flex-col gap-4">
                        <h2 className="text-center text-2xl font-bold mb-2 text-slate-900">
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

                        <div className="text-center mt-4">
                            {resendTimer > 0 ? (
                                <p className="text-sm text-slate-600">
                                    Resend OTP in {resendTimer}s
                                </p>
                            ) : (
                                <button
                                    onClick={handleResendOTP}
                                    disabled={loading}
                                    className="text-sm text-cyan-500 font-semibold hover:underline disabled:opacity-50"
                                >
                                    Resend OTP
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {/* reCAPTCHA Container */}
                <div id="recaptcha-container"></div>
            </div>
        </div>
    );
}

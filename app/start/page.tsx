'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';
import Header from '@/components/Header';
import OTPInput from '@/components/OTPInput';
import { useAuth } from '@/contexts/AuthContext';
import { initializeRecaptcha, sendOTP, verifyOTP } from '@/lib/firebase/auth';
import Select, { type SelectOption } from '@/components/inputs/Select';
import { GOAL_SELECTION_OPTIONS } from '@/lib/data/goalSelectionOptions';
import { Check, ChevronRight } from 'lucide-react';

type StepStage = 'details' | 'otp' | 'next';

const GENDER_OPTIONS: SelectOption[] = [
  { value: 'Male', label: 'Male' },
  { value: 'Female', label: 'Female' },
  { value: 'Other', label: 'Other' },
];

function normalizeIndianMobileToE164(mobileDigits: string): string | null {
  const digitsOnly = mobileDigits.replace(/\D/g, '');
  if (digitsOnly.length !== 10) return null;
  return `+91${digitsOnly}`;
}

export default function StartPage() {
  const router = useRouter();
  const { user, login } = useAuth();

  const [stage, setStage] = useState<StepStage>('details');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>('');

  const [name, setName] = useState('');
  const [age, setAge] = useState<string>('');
  const [gender, setGender] = useState<string>('');
  const [city, setCity] = useState('');
  const [goals, setGoals] = useState<{
    primary_goals: string[];
    secondary_goals: string[];
  }>({ primary_goals: [], secondary_goals: [] });
  const [mobile, setMobile] = useState('');

  const [confirmationResult, setConfirmationResult] =
    useState<ConfirmationResult | null>(null);
  const [recaptchaVerifier, setRecaptchaVerifier] =
    useState<RecaptchaVerifier | null>(null);

  const whatsappLink = useMemo(() => {
    const phone = '919536199000';
    const text = encodeURIComponent('hi');
    return `https://wa.me/${phone}?text=${text}`;
  }, []);

  useEffect(() => {
    if (user) {
      setStage('next');
      return;
    }

    if (recaptchaVerifier) return;

    try {
      const verifier = initializeRecaptcha('recaptcha-container');
      setRecaptchaVerifier(verifier);
    } catch (error) {
      console.error('Failed to initialize reCAPTCHA', error);
    }
  }, [user, recaptchaVerifier]);

  const canSubmitDetails =
    name.trim().length > 0 &&
    age.trim().length > 0 &&
    gender.trim().length > 0 &&
    city.trim().length > 0 &&
    goals.primary_goals.length > 0 &&
    mobile.replace(/\D/g, '').length === 10;

  const handlePrimaryGoalToggle = (goal: string) => {
    const primaryGoals = goals.primary_goals;
    const secondaryGoals = goals.secondary_goals;

    if (primaryGoals.includes(goal)) {
      setGoals({
        primary_goals: primaryGoals.filter((g) => g !== goal),
        secondary_goals: secondaryGoals,
      });
    } else if (primaryGoals.length < 2) {
      setGoals({
        primary_goals: [...primaryGoals, goal],
        secondary_goals: secondaryGoals.filter((g) => g !== goal),
      });
    }
  };

  const handleSecondaryGoalToggle = (goal: string) => {
    const primaryGoals = goals.primary_goals;
    const secondaryGoals = goals.secondary_goals;

    if (primaryGoals.includes(goal)) {
      return;
    }

    if (secondaryGoals.includes(goal)) {
      setGoals({
        primary_goals: primaryGoals,
        secondary_goals: secondaryGoals.filter((g) => g !== goal),
      });
    } else {
      setGoals({
        primary_goals: primaryGoals,
        secondary_goals: [...secondaryGoals, goal],
      });
    }
  };

  const handleSendOtp = async () => {
    setErrorMessage('');

    if (!recaptchaVerifier) {
      setErrorMessage('Unable to initialize login. Please refresh and try again.');
      return;
    }

    const phoneNumber = normalizeIndianMobileToE164(mobile);
    if (!phoneNumber) {
      setErrorMessage('Please enter a valid 10-digit mobile number.');
      return;
    }

    setLoading(true);
    try {
      const result = await sendOTP(phoneNumber, recaptchaVerifier);
      setConfirmationResult(result);
      setStage('otp');
    } catch (error: any) {
      setErrorMessage(error?.message || 'Failed to send OTP. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const persistPrefillResponses = () => {
    const parsedAge = Number.parseInt(age.trim(), 10);
    const prefill: Record<string, any> = {
      name: name.trim(),
      age: Number.isFinite(parsedAge) ? parsedAge : age.trim(),
      gender: gender.trim(),
      goals: {
        primary_goals: [...goals.primary_goals],
        secondary_goals: [...goals.secondary_goals],
      },
    };

    localStorage.setItem('quiz_responses', JSON.stringify(prefill));
  };

  const handleVerifyOtp = async (otp: string) => {
    setErrorMessage('');

    if (!confirmationResult) {
      setErrorMessage('Please request a new OTP.');
      setStage('details');
      return;
    }

    const phoneNumber = normalizeIndianMobileToE164(mobile);
    if (!phoneNumber) {
      setErrorMessage('Please enter a valid 10-digit mobile number.');
      setStage('details');
      return;
    }

    const parsedAge = Number.parseInt(age.trim(), 10);

    setLoading(true);
    try {
      const userCredential = await verifyOTP(confirmationResult, otp);
      const firebaseUser = userCredential.user;

      const response = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firebaseUid: firebaseUser.uid,
          phoneNumber,
          name: name.trim(),
          age: Number.isFinite(parsedAge) ? parsedAge : null,
          gender: gender.trim(),
          city: city.trim(),
          primaryGoal:
            goals.primary_goals.length > 0 ? goals.primary_goals[0] : '',
          goals: {
            primary_goals: goals.primary_goals,
            secondary_goals: goals.secondary_goals,
          },
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Failed to verify OTP.');
      }

      if (data?.user) {
        login(data.user);
      }

      persistPrefillResponses();
      setStage('next');
    } catch (error: any) {
      setErrorMessage(error?.message || 'Invalid OTP. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleContinueHere = () => {
    persistPrefillResponses();
    router.push('/quiz');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50">
      <Header currentPage="home" />
      <div className="container mx-auto px-4 sm:px-6 py-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
        <div className="bg-white rounded-2xl md:rounded-3xl shadow-xl p-6 md:p-10 w-full max-w-[920px]">
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900">
            Start the questionnaire
          </h1>
          <p className="text-slate-600 mt-2">
            Share a few details and verify your number to continue the questionnaire.
          </p>

          {errorMessage ? (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-700 text-sm">
              {errorMessage}
            </div>
          ) : null}

          {stage === 'details' ? (
            <div className="mt-7">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 max-w-3xl mx-auto">
                <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Name
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                  placeholder="Your name"
                  autoComplete="name"
                />
              </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Age
                  </label>
                  <input
                    value={age}
                    onChange={(e) => setAge(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                    placeholder="e.g. 28"
                    inputMode="numeric"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Gender
                  </label>
                  <Select
                    value={gender}
                    onChange={setGender}
                    options={GENDER_OPTIONS}
                    placeholder="Select"
                    buttonClassName="w-full"
                  />
                </div>

                <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  City
                </label>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                  placeholder="Your city"
                  autoComplete="address-level2"
                />
              </div>

                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Mobile number
                  </label>
                  <div className="flex gap-2 max-w-md">
                    <div className="flex items-center px-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-700">
                      +91
                    </div>
                    <input
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      className="flex-1 rounded-xl border border-slate-200 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                      placeholder="10-digit number"
                      inputMode="numeric"
                      autoComplete="tel"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Primary & secondary goals
                  </label>
                  <p className="text-sm text-slate-500 mb-3">
                    Pick up to two primary goals and any secondary goals that apply.
                  </p>
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr className="border-b-2 border-slate-200 bg-slate-50/80">
                          <th className="text-left py-3 px-3 md:px-4 font-semibold text-slate-700">
                            Goal
                          </th>
                          <th className="text-center py-3 px-2 md:px-4 font-semibold text-slate-700 whitespace-nowrap">
                            Primary
                            <span className="block text-xs font-normal text-slate-500 mt-0.5">
                              (max 2)
                            </span>
                          </th>
                          <th className="text-center py-3 px-2 md:px-4 font-semibold text-slate-700">
                            Secondary
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {GOAL_SELECTION_OPTIONS.map((goal, index) => {
                          const isPrimarySelected = goals.primary_goals.includes(goal);
                          const isSecondarySelected =
                            goals.secondary_goals.includes(goal);
                          const isPrimaryDisabled =
                            !isPrimarySelected && goals.primary_goals.length >= 2;
                          const isSecondaryDisabled = goals.primary_goals.includes(goal);

                          return (
                            <tr
                              key={goal}
                              className="border-b border-slate-100 hover:bg-slate-50/80 transition"
                            >
                              <td className="py-3 px-3 md:px-4 font-medium text-slate-900">
                                {index + 1}. {goal}
                              </td>
                              <td className="py-3 px-2 md:px-4 text-center">
                                <button
                                  type="button"
                                  onClick={() => handlePrimaryGoalToggle(goal)}
                                  disabled={isPrimaryDisabled}
                                  className={`w-6 h-6 rounded border-2 flex items-center justify-center mx-auto transition ${
                                    isPrimarySelected
                                      ? 'bg-teal-500 border-teal-500'
                                      : isPrimaryDisabled
                                        ? 'border-slate-200 bg-slate-100 cursor-not-allowed opacity-50'
                                        : 'border-slate-300 hover:border-teal-400 bg-white'
                                  }`}
                                >
                                  {isPrimarySelected && (
                                    <Check className="w-4 h-4 text-white" />
                                  )}
                                </button>
                              </td>
                              <td className="py-3 px-2 md:px-4 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleSecondaryGoalToggle(goal)}
                                  disabled={isSecondaryDisabled}
                                  className={`w-6 h-6 rounded border-2 flex items-center justify-center mx-auto transition ${
                                    isSecondarySelected
                                      ? 'bg-teal-500 border-teal-500'
                                      : isSecondaryDisabled
                                        ? 'border-slate-200 bg-slate-100 cursor-not-allowed opacity-50'
                                        : 'border-slate-300 hover:border-teal-400 bg-white'
                                  }`}
                                >
                                  {isSecondarySelected && (
                                    <Check className="w-4 h-4 text-white" />
                                  )}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <div id="recaptcha-container" />
                </div>

                <div className="sm:col-span-2 flex justify-center pt-2">
                  <button
                    onClick={handleSendOtp}
                    disabled={!canSubmitDetails || loading}
                    className="btn-primary px-8 py-3 bg-linear-to-r from-cyan-500 to-blue-500 text-white rounded-xl font-semibold shadow-lg disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {loading ? 'Sending OTP…' : 'Continue with OTP'}
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {stage === 'otp' ? (
            <div className="mt-7 flex flex-col items-center gap-4">
              <p className="text-slate-700 text-center max-w-lg">
                Enter the 6-digit OTP sent to <span className="font-semibold">{mobile}</span>.
              </p>
              <div className="w-full max-w-md flex justify-center">
                <OTPInput
                  length={6}
                  disabled={loading}
                  onComplete={(otp) => handleVerifyOtp(otp)}
                />
              </div>
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  onClick={() => setStage('details')}
                  disabled={loading}
                  className="rounded-xl border border-slate-200 px-6 py-3 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Change details
                </button>
              </div>
            </div>
          ) : null}

          {stage === 'next' ? (
            <div className="mt-7 flex flex-col items-center gap-3">
              <button
                onClick={handleContinueHere}
                className="inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl border border-slate-200 bg-white text-slate-900 font-semibold hover:bg-slate-50 w-[320px]"
              >
                Continue with questionnaire
                <ChevronRight size={18} className="text-slate-500" />
              </button>
              <a
                href={whatsappLink}
                className="inline-flex items-center justify-center gap-2 rounded-xl px-7 py-3 font-semibold text-white hover:opacity-95 w-[320px]"
                style={{ backgroundColor: '#25D366' }}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="shrink-0"
                >
                  <path d="M20.52 3.48A11.78 11.78 0 0 0 12.04 0C5.53 0 .24 5.29.24 11.8a11.6 11.6 0 0 0 1.58 5.9L0 24l6.46-1.7a11.85 11.85 0 0 0 5.58 1.43h.01c6.51 0 11.8-5.29 11.8-11.8 0-3.15-1.23-6.11-3.33-8.2ZM12.05 21.3h-.01a9.5 9.5 0 0 1-4.84-1.3l-.35-.2-3.83 1 1.02-3.73-.22-.38a9.47 9.47 0 0 1-1.4-4.95c0-5.25 4.28-9.53 9.54-9.53 2.55 0 4.95.99 6.75 2.78a9.44 9.44 0 0 1 2.8 6.75c0 5.25-4.28 9.54-9.56 9.56Zm5.41-7.16c-.3-.15-1.77-.87-2.04-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.95 1.17-.18.2-.35.23-.65.08-.3-.15-1.26-.46-2.39-1.47-.88-.78-1.47-1.74-1.64-2.04-.17-.3-.02-.46.13-.61.14-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.38-.02-.53-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.5-.17 0-.37-.02-.57-.02-.2 0-.53.08-.8.38-.27.3-1.05 1.03-1.05 2.5 0 1.47 1.08 2.9 1.23 3.1.15.2 2.13 3.25 5.15 4.55.72.31 1.28.49 1.72.63.72.23 1.37.2 1.89.12.58-.09 1.77-.72 2.02-1.42.25-.7.25-1.3.17-1.42-.08-.12-.27-.2-.57-.35Z" />
                </svg>
                Continue on WhatsApp
              </a>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}


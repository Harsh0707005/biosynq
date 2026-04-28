'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';
import Header from '@/components/Header';
import OTPInput from '@/components/OTPInput';
import { useAuth } from '@/contexts/AuthContext';
import { initializeRecaptcha, sendOTP, verifyOTP } from '@/lib/firebase/auth';
import { ipdStateAllowsDashboard } from '@/lib/ipd/dashboardAccess';
import { GOAL_SELECTION_OPTIONS } from '@/lib/data/goalSelectionOptions';
import { Check, ChevronRight } from 'lucide-react';

type StepStage = 'details' | 'otp' | 'explainer' | 'next';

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
    if (user) return;

    if (recaptchaVerifier) return;

    try {
      const verifier = initializeRecaptcha('recaptcha-container');
      setRecaptchaVerifier(verifier);
    } catch (error) {
      console.error('Failed to initialize reCAPTCHA', error);
    }
  }, [user, recaptchaVerifier]);

  useEffect(() => {
    if (!user) return;
    // Prevent auto-routing right after OTP verification for new users.
    // They should continue through explainer -> questionnaire.
    if (stage !== 'details') return;

    let cancelled = false;
    const routeExistingUser = async () => {
      try {
        const ipdRes = await fetch('/api/ipd/status');
        if (!cancelled && ipdRes.ok) {
          const ipd = await ipdRes.json();
          if (ipdStateAllowsDashboard(ipd?.state)) {
            router.replace('/dashboard');
            return;
          }
        }
      } catch (error) {
        console.error('Error resolving start route:', error);
      }

      if (!cancelled) {
        router.replace('/funnel/48h');
      }
    };

    routeExistingUser();
    return () => {
      cancelled = true;
    };
  }, [user, router, stage]);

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
      setStage('explainer');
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

  if (stage === 'explainer') {
    return (
      <div style={{ minHeight: '100vh', background: '#f7f4ee' }}>
        <Header currentPage="home" />
        <div style={{ paddingTop: 'var(--header-h)' }}>
          <div className="max-w-[500px] mx-auto px-5 pb-20 pt-6">

            {/* Time banner */}
            <div className="rounded-2xl p-5 flex items-center gap-5" style={{ background: '#1e4a30' }}>
              <div className="shrink-0 w-16 h-16 rounded-full flex flex-col items-center justify-center" style={{ background: 'rgba(255,255,255,0.12)', border: '1.5px solid rgba(255,255,255,0.25)' }}>
                <span className="text-white text-2xl font-light leading-none" style={{ fontFamily: 'Georgia, serif' }}>8</span>
                <span className="text-white/60 text-[10px] uppercase tracking-wider mt-0.5">min</span>
              </div>
              <div>
                <p className="text-white font-medium text-sm leading-snug">This assessment takes 8–10 minutes</p>
                <p className="text-white/60 text-xs mt-1 leading-relaxed">Not because we couldn't make it shorter. Because we chose not to.</p>
              </div>
            </div>

            {/* Founder note */}
            <div className="mt-6">
              <p className="text-[10px] font-medium uppercase tracking-widest mb-3" style={{ color: '#6b7f71' }}>A note before you start</p>
              <div className="bg-white rounded-2xl p-5 border relative" style={{ borderColor: '#d8d1c2' }}>
                <span className="absolute top-2 left-4 text-5xl leading-none select-none pointer-events-none" style={{ fontFamily: 'Georgia, serif', color: '#e4ede7' }}>"</span>
                <div className="relative z-10 pt-4 space-y-3 text-sm leading-relaxed" style={{ color: '#3d5244' }}>
                  <p>We had a choice. I could have built a 90-second quiz — ask your age, your goal, maybe your sleep quality. A lot of supplement brands do exactly that.</p>
                  <p>I wouldn't do that to myself. So I won't do it to you.</p>
                  <p>Every question ahead has a clinical reason. Your answers score seven biological indices — from how your body metabolises energy, to inflammation signals, to hormonal patterns. These scores determine what actually goes in your sachet. <strong className="font-medium" style={{ color: '#1e4a30' }}>Not a template. Your biology.</strong></p>
                  <p>Give it 8–10 honest minutes. That's all we need to start getting this right.</p>
                </div>
                <div className="mt-4 pt-4 flex items-center gap-3" style={{ borderTop: '1px solid #efebe1' }}>
                  <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-sm" style={{ background: '#e4ede7', border: '1.5px solid #2d6644', fontFamily: 'Georgia, serif', color: '#1e4a30' }}>P</div>
                  <div>
                    <p className="text-sm font-medium" style={{ color: '#1c2b1f' }}>Prateek Siyal</p>
                    <p className="text-xs" style={{ color: '#6b7f71' }}>Founder, Uveraa</p>
                  </div>
                </div>
              </div>
            </div>

            {/* What we'll cover */}
            <div className="mt-6">
              <div className="flex items-baseline justify-between mb-3">
                <p className="text-sm font-medium" style={{ color: '#1c2b1f' }}>What we'll cover</p>
                <p className="text-xs" style={{ color: '#6b7f71' }}>6 areas · ~8 min</p>
              </div>
              <div className="space-y-2">
                {[
                  { icon: '👤', bg: '#e4ede7', label: 'Profile & Goals', desc: 'Who you are, what you want to fix', time: '~1 min' },
                  { icon: '⚡', bg: '#e8f0fb', label: 'Energy, Sleep & Stress', desc: 'Your vitality patterns across the day', time: '~2 min' },
                  { icon: '🫁', bg: '#fdeee8', label: 'Body & Gut Symptoms', desc: 'How your body signals its needs', time: '~1.5 min' },
                  { icon: '🔬', bg: '#f5edf8', label: 'Hormonal Health', desc: 'Specific to your biology', time: '~30 sec' },
                  { icon: '🥗', bg: '#fef7e6', label: 'Lifestyle & Nutrition', desc: 'Your daily patterns and diet profile', time: '~2 min' },
                  { icon: '🛡️', bg: '#efebe1', label: 'Health & Safety', desc: 'Conditions, medications, safety flags', time: '~1 min' },
                ].map((s) => (
                  <div key={s.label} className="bg-white rounded-xl px-4 py-3 flex items-center gap-3 border" style={{ borderColor: '#d8d1c2' }}>
                    <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-base" style={{ background: s.bg }}>{s.icon}</div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate" style={{ color: '#1c2b1f' }}>{s.label}</p>
                      <p className="text-xs truncate" style={{ color: '#6b7f71' }}>{s.desc}</p>
                    </div>
                    <span className="text-xs font-medium px-2 py-1 rounded-full shrink-0" style={{ background: '#e4ede7', color: '#2d6644' }}>{s.time}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* What happens after */}
            <div className="mt-6">
              <p className="text-lg mb-4" style={{ fontFamily: 'Georgia, serif', color: '#1c2b1f' }}>What happens after</p>
              <div className="space-y-5">
                {[
                  { n: '1', title: 'Complete this assessment', sub: '8–10 minutes · 6 clinical areas', tag: 'Right now', tagStyle: { background: '#e4ede7', color: '#2d6644' }, active: true },
                  { n: '2', title: 'Get your free Body Score + likely deficiencies', sub: 'Instantly after you finish. Your biological health across 5 domains, plus a report on nutrient gaps behind your symptoms.', tag: 'Free · Instant', tagStyle: { background: '#f5e9e2', color: '#b85c35' }, active: false },
                  { n: '3', title: 'Upload blood report or schedule one', sub: "Already have a blood report? Upload it. Or we'll arrange a home collection. This separates a generic plan from one built on your actual biology.", tag: 'Crucial for accuracy', tagStyle: { background: '#fdeee8', color: '#b85c35', border: '1px solid #f0c4b0' }, active: false, highlight: true },
                  { n: '4', title: 'Review, activate & receive your 30-day kit', sub: "See your full plan — every supplement, why it's there. Once you activate, your kit ships within 3 days as pre-curated daily sachets.", active: false },
                ].map((step) => (
                  <div key={step.n} className={`flex items-start gap-4 ${step.highlight ? 'rounded-2xl p-3' : ''}`} style={step.highlight ? { background: '#fff9f6', border: '1.5px solid #f0c4b0' } : {}}>
                    <div className="flex flex-col items-center shrink-0">
                      <div className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium" style={step.active ? { background: '#1e4a30', color: '#fff' } : step.highlight ? { background: '#b85c35', color: '#fff' } : { background: '#efebe1', border: '1.5px solid #d8d1c2', color: '#6b7f71' }}>{step.n}</div>
                      {step.n !== '4' && <div className="w-px flex-1 min-h-[20px] mt-1" style={{ background: '#d8d1c2' }} />}
                    </div>
                    <div className="flex-1 pt-1 pb-1">
                      <p className="text-sm font-medium" style={{ color: '#1c2b1f' }}>{step.title}</p>
                      <p className="text-xs mt-1 leading-relaxed" style={{ color: '#6b7f71' }}>{step.sub}</p>
                      {step.tag && <span className="inline-block mt-2 text-[11px] font-medium px-2.5 py-1 rounded-full" style={step.tagStyle}>{step.tag}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Closing line */}
            <div className="mt-8 text-center px-2">
              <p className="text-lg italic leading-relaxed" style={{ fontFamily: 'Georgia, serif', color: '#1e4a30' }}>Fill this honestly. Share your blood work. The rest is on us.</p>
            </div>

            {/* CTA */}
            <div className="mt-6">
              <button
                onClick={() => setStage('next')}
                className="w-full py-4 rounded-2xl text-white font-medium text-sm tracking-wide transition active:scale-[0.98]"
                style={{ background: '#1e4a30' }}
              >
                Start My Biology Assessment →
              </button>
              <p className="text-center mt-3 text-xs" style={{ color: '#6b7f71' }}>Your answers are clinically reviewed, not shared, and used only to build your plan.</p>
            </div>

          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ background: '#f7f4ee' }}>
      <Header currentPage="home" />
      <div className="container mx-auto px-4 sm:px-6 py-10 min-h-[calc(100vh-80px)] flex items-center justify-center">
        <div className="bg-white rounded-2xl md:rounded-3xl shadow-sm border p-6 md:p-10 w-full max-w-[920px]" style={{ borderColor: '#d8d1c2' }}>
          <h1 className="text-2xl md:text-3xl font-bold" style={{ color: '#1c2b1f', fontFamily: 'Georgia, serif' }}>
            Start the questionnaire
          </h1>
          <p className="mt-2 text-sm" style={{ color: '#6b7f71' }}>
            Share a few details and verify your number to continue.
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
                <label className="block text-sm font-medium mb-1" style={{ color: '#3d5244' }}>
                  Name
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border px-4 py-3 focus:outline-none focus:ring-2 bg-white" style={{ borderColor: '#d8d1c2' }} onFocus={e => e.currentTarget.style.boxShadow = '0 0 0 2px #2d6644'} onBlur={e => e.currentTarget.style.boxShadow = ''}
                  placeholder="Your name"
                  autoComplete="name"
                />
              </div>

                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: '#3d5244' }}>
                    Age
                  </label>
                  <input
                    value={age}
                    onChange={(e) => setAge(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
                    className="w-full rounded-xl border px-4 py-3 focus:outline-none focus:ring-2 bg-white" style={{ borderColor: '#d8d1c2' }} onFocus={e => e.currentTarget.style.boxShadow = '0 0 0 2px #2d6644'} onBlur={e => e.currentTarget.style.boxShadow = ''}
                    placeholder="e.g. 28"
                    inputMode="numeric"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: '#3d5244' }}>
                    Gender
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setGender('Male')}
                      className="rounded-xl border px-4 py-3.5 text-sm font-semibold transition min-h-[48px]"
                      style={
                        gender === 'Male'
                          ? { borderColor: '#1e4a30', background: '#e4ede7', color: '#1c2b1f' }
                          : { borderColor: '#d8d1c2', background: '#fff', color: '#3d5244' }
                      }
                    >
                      Male
                    </button>
                    <button
                      type="button"
                      onClick={() => setGender('Female')}
                      className="rounded-xl border px-4 py-3.5 text-sm font-semibold transition min-h-[48px]"
                      style={
                        gender === 'Female'
                          ? { borderColor: '#1e4a30', background: '#e4ede7', color: '#1c2b1f' }
                          : { borderColor: '#d8d1c2', background: '#fff', color: '#3d5244' }
                      }
                    >
                      Female
                    </button>
                  </div>
                </div>

                <div>
                <label className="block text-sm font-medium mb-1" style={{ color: '#3d5244' }}>
                  City
                </label>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-xl border px-4 py-3 focus:outline-none focus:ring-2 bg-white" style={{ borderColor: '#d8d1c2' }} onFocus={e => e.currentTarget.style.boxShadow = '0 0 0 2px #2d6644'} onBlur={e => e.currentTarget.style.boxShadow = ''}
                  placeholder="Your city"
                  autoComplete="address-level2"
                />
              </div>

                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium mb-1" style={{ color: '#3d5244' }}>
                    Mobile number
                  </label>
                  <div className="flex gap-2 max-w-md">
                    <div className="flex items-center px-3 rounded-xl border font-medium" style={{ borderColor: '#d8d1c2', background: '#efebe1', color: '#3d5244' }}>
                      +91
                    </div>
                    <input
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      className="flex-1 rounded-xl border px-4 py-3 focus:outline-none bg-white" style={{ borderColor: '#d8d1c2' }} onFocus={e => e.currentTarget.style.boxShadow = '0 0 0 2px #2d6644'} onBlur={e => e.currentTarget.style.boxShadow = ''}
                      placeholder="10-digit number"
                      inputMode="numeric"
                      autoComplete="tel"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium mb-1" style={{ color: '#3d5244' }}>
                    Primary & secondary goals
                  </label>
                  <p className="text-sm text-slate-500 mb-3">
                    Pick up to two primary goals and any secondary goals that apply.
                  </p>
                  <div className="overflow-x-auto rounded-xl border" style={{ borderColor: '#d8d1c2' }}>
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr className="border-b-2" style={{ borderColor: '#d8d1c2', background: '#efebe1' }}>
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
                              className="border-b transition"
                              style={{ borderColor: '#efebe1' }}
                            >
                              <td className="py-3 px-3 md:px-4 font-medium text-slate-900">
                                {index + 1}. {goal}
                              </td>
                              <td className="py-3 px-2 md:px-4 text-center">
                                <button
                                  type="button"
                                  onClick={() => handlePrimaryGoalToggle(goal)}
                                  disabled={isPrimaryDisabled}
                                  className="w-6 h-6 rounded border-2 flex items-center justify-center mx-auto transition"
                                  style={isPrimarySelected ? { background: '#1e4a30', borderColor: '#1e4a30' } : isPrimaryDisabled ? { borderColor: '#d8d1c2', background: '#f7f4ee', cursor: 'not-allowed', opacity: 0.5 } : { borderColor: '#d8d1c2', background: '#fff' }}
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
                                  className="w-6 h-6 rounded border-2 flex items-center justify-center mx-auto transition"
                                  style={isSecondarySelected ? { background: '#2d6644', borderColor: '#2d6644' } : isSecondaryDisabled ? { borderColor: '#d8d1c2', background: '#f7f4ee', cursor: 'not-allowed', opacity: 0.5 } : { borderColor: '#d8d1c2', background: '#fff' }}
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
                    className="btn-primary px-8 py-3 text-white rounded-xl font-semibold shadow-md disabled:opacity-60 disabled:cursor-not-allowed"
                    style={{ background: '#1e4a30' }}
                  >
                    {loading ? 'Sending OTP…' : 'Continue with OTP'}
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {stage === 'otp' ? (
            <div className="mt-7 flex flex-col items-center gap-4">
              <p className="text-center max-w-lg" style={{ color: '#3d5244' }}>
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
                  className="rounded-xl border px-6 py-3 font-semibold disabled:opacity-60"
                  style={{ borderColor: '#d8d1c2', color: '#3d5244' }}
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
                className="inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl border font-semibold w-full max-w-xs"
                style={{ borderColor: '#d8d1c2', color: '#1c2b1f', background: '#fff' }}
              >
                Continue with questionnaire
                <ChevronRight size={18} style={{ color: '#6b7f71' }} />
              </button>
              <a
                href={whatsappLink}
                className="inline-flex items-center justify-center gap-2 rounded-xl px-7 py-3 font-semibold text-white hover:opacity-95 w-full max-w-xs"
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


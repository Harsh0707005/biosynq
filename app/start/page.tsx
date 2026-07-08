'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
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

function StartPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromWhatsapp = searchParams.get('from') === 'whatsapp';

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

  // Pre-fill user data for WhatsApp users (already authenticated via magic link)
  useEffect(() => {
    if (!user || !fromWhatsapp) return;
    if (user.name) setName(user.name);
    if (user.age) setAge(String(user.age));
    if (user.gender) setGender(user.gender);
  }, [user, fromWhatsapp]);

  // reCAPTCHA init — not needed for WhatsApp users (already authenticated)
  useEffect(() => {
    if (user) return;
    if (fromWhatsapp) return;
    if (recaptchaVerifier) return;

    try {
      const verifier = initializeRecaptcha('recaptcha-container');
      setRecaptchaVerifier(verifier);
    } catch (error) {
      console.error('Failed to initialize reCAPTCHA', error);
    }
  }, [user, fromWhatsapp, recaptchaVerifier]);

  // Redirect existing authenticated users — skip when coming from WhatsApp
  useEffect(() => {
    if (!user) return;
    if (stage !== 'details') return;
    if (fromWhatsapp) return; // WhatsApp users stay on the details form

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
  }, [user, router, stage, fromWhatsapp]);

  const canSubmitDetails = fromWhatsapp
    ? name.trim().length > 0 &&
      age.trim().length > 0 &&
      gender.trim().length > 0 &&
      city.trim().length > 0 &&
      goals.primary_goals.length > 0
    : name.trim().length > 0 &&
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

  // WhatsApp path: save details via API (no phone/OTP), then show explainer
  const handleWhatsappSubmit = async () => {
    setErrorMessage('');
    setLoading(true);

    try {
      const parsedAge = Number.parseInt(age.trim(), 10);

      const res = await fetch('/api/auth/whatsapp-onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          age: Number.isFinite(parsedAge) ? parsedAge : age.trim(),
          gender: gender.trim(),
          city: city.trim(),
          goals,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data?.error || 'Something went wrong. Please try again.');
      }

      // Reflect updated profile in auth context
      if (user) {
        login({
          ...user,
          name: name.trim(),
          age: Number.isFinite(parsedAge) ? parsedAge : user.age,
          gender: gender.trim(),
        });
      }

      persistPrefillResponses();
      setStage('explainer');
    } catch (error: any) {
      setErrorMessage(error?.message || 'Failed to save details. Please try again.');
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
      <div style={{ minHeight: '100vh', background: '#FFFFFF' }}>
        <Header currentPage="home" />
        <div style={{ paddingTop: 'calc(var(--header-h) + 40px)' }}>
          <div style={{ maxWidth: '780px', margin: '0 auto', padding: '40px 24px', paddingBottom: 'calc(9rem + env(safe-area-inset-bottom, 0px))' }}>

            {/* Time banner */}
            <div className="flex items-center gap-5 p-6" style={{ background: '#F4F4F4', borderRadius: '8px' }}>
              <div className="shrink-0 flex flex-col items-center justify-center" style={{ width: '90px', height: '90px', borderRadius: '50%', background: '#111111', color: '#FFFFFF' }}>
                <span style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: '32px', lineHeight: 1 }}>8</span>
                <span style={{ fontFamily: 'DM Sans, sans-serif', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '1px', color: 'rgba(255,255,255,0.6)', marginTop: '2px' }}>MIN</span>
              </div>
              <div>
                <p className="font-semibold text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>This assessment takes 8–10 minutes</p>
                <p className="text-sm mt-1 leading-relaxed" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>Not because we couldn't make it shorter. Because we chose not to.</p>
              </div>
            </div>

            {/* Founder note */}
            <div className="mt-8">
              <p className="mb-4 font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px', color: '#999' }}>BEFORE YOU START</p>
              <div className="p-5" style={{ background: '#FFFFFF', border: '1px solid #DDD', borderRadius: '6px' }}>
                <div className="space-y-3 text-sm leading-relaxed" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>
                  <p>We skipped the 90-second quiz. Every question scores seven biological indices and shapes what's in your sachet — <strong className="font-semibold" style={{ color: '#111111' }}>not a template. Your biology.</strong></p>
                  <p>Eight honest minutes. That's all we need.</p>
                </div>
                <div className="mt-4 pt-4 flex items-center gap-3" style={{ borderTop: '1px solid #EEE' }}>
                  <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-sm font-semibold" style={{ background: '#F4F4F4', color: '#999', fontFamily: 'DM Serif Display, Georgia, serif' }}>P</div>
                  <div>
                    <p className="text-sm font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>Prateek Siyal</p>
                    <p style={{ fontFamily: 'DM Sans, sans-serif', fontSize: '11px', color: '#999' }}>Founder, Uveraa</p>
                  </div>
                </div>
              </div>
            </div>

            {/* What we'll cover */}
            <div className="mt-8">
              <p className="mb-4 font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '1px', color: '#999' }}>WHAT WE'LL COVER</p>
              <div className="flex flex-col gap-3">
                {[
                  { icon: '👤', label: 'Profile & Goals', desc: 'Who you are, what you want to fix', time: '~1 min' },
                  { icon: '⚡', label: 'Energy, Sleep & Stress', desc: 'Your vitality patterns across the day', time: '~2 min' },
                  { icon: '🫁', label: 'Body Symptoms', desc: 'Digestion, immunity, skin, recovery', time: '~1 min' },
                  { icon: '🔬', label: 'Hormonal Health', desc: 'Cycles, mood, reproductive health', time: '~1 min' },
                  { icon: '🥗', label: 'Lifestyle & Nutrition', desc: 'Diet, exercise, habits, routines', time: '~2 min' },
                  { icon: '🛡️', label: 'Health Background', desc: 'Medical history, medications, allergies', time: '~1 min' },
                ].map((s) => (
                  <div key={s.label} className="flex items-center gap-3 p-4" style={{ background: '#FFFFFF', border: '1px solid #DDD', borderRadius: '6px' }}>
                    <span className="text-lg shrink-0" style={{ minWidth: '24px' }}>{s.icon}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>{s.label}</p>
                      <p className="text-xs mt-0.5" style={{ fontFamily: 'DM Sans, sans-serif', color: '#999' }}>{s.desc}</p>
                    </div>
                    <span className="text-xs font-medium shrink-0" style={{ fontFamily: 'DM Sans, sans-serif', color: '#FF4800' }}>{s.time}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* What happens after */}
            <div className="mt-8">
              <p className="mb-6" style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: '18px', color: '#111111' }}>What happens after</p>
              <div className="space-y-6">
                {[
                  { n: '1', title: 'Complete this assessment', sub: '8–10 minutes · 6 clinical areas', tag: 'Right now', tagBg: '#F4F4F4', tagColor: '#FF4800', active: true },
                  { n: '2', title: 'Get your free Body Score + likely deficiencies', sub: 'Instantly after you finish. Your biological health across 5 domains, plus a report on nutrient gaps behind your symptoms.', tag: 'Free · Instant', tagBg: '#F4F4F4', tagColor: '#FF4800', active: false },
                  { n: '3', title: 'Upload blood report or schedule one', sub: "Already have a blood report? Upload it. Or we'll arrange a home collection. This separates a generic plan from one built on your actual biology.", tag: 'Crucial for accuracy', tagBg: '#FFF5F0', tagColor: '#FF4800', active: false, highlight: true },
                  { n: '4', title: 'Review, activate & receive your 30-day kit', sub: "See your full plan — every supplement, why it's there. Once you activate, your kit ships within 3 days as pre-curated daily sachets.", active: false },
                ].map((step) => (
                  <div key={step.n} className={`flex items-start gap-4 ${step.highlight ? 'p-4' : ''}`}
                    style={step.highlight ? { background: '#FFF5F0', borderLeft: '4px solid #FF4800', borderRadius: '4px' } : {}}>
                    <div className="flex flex-col items-center shrink-0">
                      <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold"
                        style={step.active
                          ? { background: '#111111', color: '#FFFFFF' }
                          : step.highlight
                            ? { background: '#FF4800', color: '#FFFFFF' }
                            : { background: '#F4F4F4', border: '1.5px solid #CCC', color: '#666', fontFamily: 'DM Sans, sans-serif' }}>
                        {step.n}
                      </div>
                      {step.n !== '4' && <div className="w-px flex-1 min-h-[20px] mt-1" style={{ background: '#DDD' }} />}
                    </div>
                    <div className="flex-1 pt-1 pb-1">
                      <p className="text-sm font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>{step.title}</p>
                      <p className="text-xs mt-1 leading-relaxed" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>{step.sub}</p>
                      {step.tag && (
                        <span className="inline-block mt-2 text-xs font-semibold px-2 py-1" style={{ background: step.tagBg, color: step.tagColor, borderRadius: '3px' }}>
                          {step.tag}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Closing line */}
            <p className="mt-10 text-center italic text-base" style={{ fontFamily: 'DM Serif Display, Georgia, serif', color: '#666' }}>
              Fill this honestly. Share your blood work. The rest is on us.
            </p>

          </div>
        </div>

        {/* Sticky CTA — WhatsApp users go directly to quiz, web users see the options stage */}
        <div
          className="fixed bottom-0 left-0 right-0 z-40 border-t"
          style={{
            background: 'rgba(255,255,255,0.95)',
            borderColor: '#EEE',
            backdropFilter: 'blur(8px)',
            paddingBottom: 'max(12px, env(safe-area-inset-bottom, 0px))',
          }}
        >
          <div className="mx-auto px-6 pt-3" style={{ maxWidth: '780px' }}>
            <button
              onClick={() => fromWhatsapp ? router.push('/quiz') : setStage('next')}
              className="w-full py-3 text-white text-sm font-semibold transition"
              style={{ background: '#111111', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
            >
              Start My Biology Assessment →
            </button>
            <p className="text-center mt-3 text-xs" style={{ fontFamily: 'DM Sans, sans-serif', color: '#999' }}>
              Your answers are clinically reviewed, not shared, and used only to build your plan.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ background: '#FFFFFF' }}>
      <Header currentPage="home" />
      <div className="mx-auto px-4 sm:px-6 py-10" style={{ maxWidth: '780px', paddingTop: 'calc(var(--header-h) + 40px)' }}>
        <h1 className="mb-1" style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: '32px', color: '#111111' }}>
          Start the questionnaire
        </h1>
        <p className="mb-8 text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>
          Share a few details and verify your number to continue.
        </p>

        {errorMessage ? (
          <div className="mb-6 px-4 py-3 text-sm" style={{ background: '#FFF5F0', border: '1px solid #FF4800', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif', color: '#FF4800' }}>
            {errorMessage}
          </div>
        ) : null}

        {stage === 'details' ? (
          <div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
              {/* Name */}
              <div className="sm:col-span-2">
                <label className="block text-sm font-semibold mb-2" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>Name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-4 py-3 focus:outline-none transition bg-white"
                  style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif', fontSize: '14px' }}
                  onFocus={e => (e.currentTarget.style.borderColor = '#FF4800')}
                  onBlur={e => (e.currentTarget.style.borderColor = '#CCC')}
                  placeholder="Your name"
                  autoComplete="name"
                />
              </div>

              {/* Age */}
              <div>
                <label className="block text-sm font-semibold mb-2" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>Age</label>
                <input
                  value={age}
                  onChange={(e) => setAge(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
                  className="w-full px-4 py-3 focus:outline-none transition bg-white"
                  style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif', fontSize: '14px' }}
                  onFocus={e => (e.currentTarget.style.borderColor = '#FF4800')}
                  onBlur={e => (e.currentTarget.style.borderColor = '#CCC')}
                  placeholder="e.g. 28"
                  inputMode="numeric"
                />
              </div>

              {/* Gender */}
              <div>
                <label className="block text-sm font-semibold mb-2" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>Gender</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setGender('Male')}
                    className="flex-1 py-3 text-sm font-semibold transition"
                    style={gender === 'Male'
                      ? { border: '2px solid #FF4800', borderRadius: '6px', background: '#FFF5F0', color: '#111111', fontFamily: 'DM Sans, sans-serif' }
                      : { border: '2px solid #CCC', borderRadius: '6px', background: '#fff', color: '#111111', fontFamily: 'DM Sans, sans-serif' }}
                  >
                    Male
                  </button>
                  <button
                    type="button"
                    onClick={() => setGender('Female')}
                    className="flex-1 py-3 text-sm font-semibold transition"
                    style={gender === 'Female'
                      ? { border: '2px solid #FF4800', borderRadius: '6px', background: '#FFF5F0', color: '#111111', fontFamily: 'DM Sans, sans-serif' }
                      : { border: '2px solid #CCC', borderRadius: '6px', background: '#fff', color: '#111111', fontFamily: 'DM Sans, sans-serif' }}
                  >
                    Female
                  </button>
                </div>
              </div>

              {/* City */}
              <div>
                <label className="block text-sm font-semibold mb-2" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>City</label>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-4 py-3 focus:outline-none transition bg-white"
                  style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif', fontSize: '14px' }}
                  onFocus={e => (e.currentTarget.style.borderColor = '#FF4800')}
                  onBlur={e => (e.currentTarget.style.borderColor = '#CCC')}
                  placeholder="Your city"
                  autoComplete="address-level2"
                />
              </div>

              {/* Mobile — hidden for WhatsApp users */}
              {!fromWhatsapp && (
                <div className="sm:col-span-2">
                  <label className="block text-sm font-semibold mb-2" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>Mobile number</label>
                  <div className="flex gap-2">
                    <div className="flex items-center px-3 py-3 text-sm font-medium shrink-0"
                      style={{ border: '2px solid #CCC', borderRadius: '6px', background: '#F4F4F4', color: '#666', fontFamily: 'DM Sans, sans-serif', cursor: 'not-allowed' }}>
                      +91
                    </div>
                    <input
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      className="flex-1 px-4 py-3 focus:outline-none transition bg-white"
                      style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif', fontSize: '14px' }}
                      onFocus={e => (e.currentTarget.style.borderColor = '#FF4800')}
                      onBlur={e => (e.currentTarget.style.borderColor = '#CCC')}
                      placeholder="10-digit number"
                      inputMode="numeric"
                      autoComplete="tel"
                    />
                  </div>
                </div>
              )}

              {/* Goals table */}
              <div className="sm:col-span-2">
                <label className="block text-sm font-semibold mb-1" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>
                  Primary & secondary goals
                </label>
                <p className="text-xs mb-3" style={{ fontFamily: 'DM Sans, sans-serif', color: '#999' }}>
                  Pick up to two primary goals and any secondary goals that apply.
                </p>
                <div className="overflow-x-auto" style={{ border: '1px solid #DDD', borderRadius: '6px' }}>
                  <table className="w-full" style={{ borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: '#F4F4F4', borderBottom: '1px solid #DDD' }}>
                        <th className="text-left py-3 px-4 text-sm font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>Goal</th>
                        <th className="text-center py-3 px-4 text-sm font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>
                          Primary<br /><span className="text-xs font-normal" style={{ color: '#999' }}>(max 2)</span>
                        </th>
                        <th className="text-center py-3 px-4 text-sm font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>Secondary</th>
                      </tr>
                    </thead>
                    <tbody>
                      {GOAL_SELECTION_OPTIONS.map((goal, index) => {
                        const isPrimarySelected = goals.primary_goals.includes(goal);
                        const isSecondarySelected = goals.secondary_goals.includes(goal);
                        const isPrimaryDisabled = !isPrimarySelected && goals.primary_goals.length >= 2;
                        const isSecondaryDisabled = goals.primary_goals.includes(goal);

                        return (
                          <tr key={goal} style={{ borderBottom: '1px solid #DDD' }}>
                            <td className="py-3 px-4 text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>
                              {index + 1}. {goal}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <button
                                type="button"
                                onClick={() => handlePrimaryGoalToggle(goal)}
                                disabled={isPrimaryDisabled}
                                className="w-5 h-5 rounded flex items-center justify-center mx-auto transition"
                                style={isPrimarySelected
                                  ? { background: '#FF4800', border: '2px solid #FF4800' }
                                  : isPrimaryDisabled
                                    ? { border: '2px solid #CCC', background: '#F4F4F4', cursor: 'not-allowed', opacity: 0.5 }
                                    : { border: '2px solid #CCC', background: '#fff', cursor: 'pointer' }}
                              >
                                {isPrimarySelected && <Check className="w-3 h-3 text-white" />}
                              </button>
                            </td>
                            <td className="py-3 px-4 text-center">
                              <button
                                type="button"
                                onClick={() => handleSecondaryGoalToggle(goal)}
                                disabled={isSecondaryDisabled}
                                className="w-5 h-5 rounded flex items-center justify-center mx-auto transition"
                                style={isSecondarySelected
                                  ? { background: '#FF4800', border: '2px solid #FF4800' }
                                  : isSecondaryDisabled
                                    ? { border: '2px solid #CCC', background: '#F4F4F4', cursor: 'not-allowed', opacity: 0.5 }
                                    : { border: '2px solid #CCC', background: '#fff', cursor: 'pointer' }}
                              >
                                {isSecondarySelected && <Check className="w-3 h-3 text-white" />}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {!fromWhatsapp && (
                <div className="sm:col-span-2">
                  <div id="recaptcha-container" />
                </div>
              )}

              <div className="sm:col-span-2 flex justify-end pt-2">
                <button
                  onClick={fromWhatsapp ? handleWhatsappSubmit : handleSendOtp}
                  disabled={!canSubmitDetails || loading}
                  className="px-8 py-3 text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition"
                  style={{ background: '#111111', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                >
                  {loading ? (fromWhatsapp ? 'Saving…' : 'Sending OTP…') : 'Next →'}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {stage === 'otp' ? (
          <div className="flex flex-col items-center gap-5">
            <p className="text-center text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>
              Enter the 6-digit OTP sent to <span className="font-semibold" style={{ color: '#111111' }}>{mobile}</span>.
            </p>
            <div className="w-full max-w-md flex justify-center">
              <OTPInput
                length={6}
                disabled={loading}
                onComplete={(otp) => handleVerifyOtp(otp)}
              />
            </div>
            <button
              onClick={() => setStage('details')}
              disabled={loading}
              className="px-6 py-2.5 text-sm font-medium disabled:opacity-40 transition"
              style={{ border: '2px solid #CCC', borderRadius: '6px', color: '#666', background: '#fff', fontFamily: 'DM Sans, sans-serif' }}
            >
              ← Change details
            </button>
          </div>
        ) : null}

        {stage === 'next' ? (
          <div className="flex flex-col items-center gap-3">
            <button
              onClick={handleContinueHere}
              className="inline-flex items-center justify-center gap-2 px-7 py-3 text-sm font-semibold w-full max-w-xs transition"
              style={{ border: '2px solid #111111', borderRadius: '6px', color: '#111111', background: '#fff', fontFamily: 'DM Sans, sans-serif' }}
            >
              Continue with questionnaire
              <ChevronRight size={16} />
            </button>
            <a
              href={whatsappLink}
              className="inline-flex items-center justify-center gap-2 px-7 py-3 text-sm font-semibold text-white hover:opacity-95 w-full max-w-xs"
              style={{ backgroundColor: '#25D366', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="shrink-0">
                <path d="M20.52 3.48A11.78 11.78 0 0 0 12.04 0C5.53 0 .24 5.29.24 11.8a11.6 11.6 0 0 0 1.58 5.9L0 24l6.46-1.7a11.85 11.85 0 0 0 5.58 1.43h.01c6.51 0 11.8-5.29 11.8-11.8 0-3.15-1.23-6.11-3.33-8.2ZM12.05 21.3h-.01a9.5 9.5 0 0 1-4.84-1.3l-.35-.2-3.83 1 1.02-3.73-.22-.38a9.47 9.47 0 0 1-1.4-4.95c0-5.25 4.28-9.53 9.54-9.53 2.55 0 4.95.99 6.75 2.78a9.44 9.44 0 0 1 2.8 6.75c0 5.25-4.28 9.54-9.56 9.56Zm5.41-7.16c-.3-.15-1.77-.87-2.04-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.95 1.17-.18.2-.35.23-.65.08-.3-.15-1.26-.46-2.39-1.47-.88-.78-1.47-1.74-1.64-2.04-.17-.3-.02-.46.13-.61.14-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.38-.02-.53-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.5-.17 0-.37-.02-.57-.02-.2 0-.53.08-.8.38-.27.3-1.05 1.03-1.05 2.5 0 1.47 1.08 2.9 1.23 3.1.15.2 2.13 3.25 5.15 4.55.72.31 1.28.49 1.72.63.72.23 1.37.2 1.89.12.58-.09 1.77-.72 2.02-1.42.25-.7.25-1.3.17-1.42-.08-.12-.27-.2-.57-.35Z" />
              </svg>
              Continue on WhatsApp
            </a>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function StartPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" style={{ background: '#FFFFFF' }} />}>
      <StartPageContent />
    </Suspense>
  );
}

'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Header from '@/components/Header';
import { useAuth } from '@/contexts/AuthContext';
import { ipdStateAllowsDashboard } from '@/lib/ipd/dashboardAccess';
import { GOAL_SELECTION_OPTIONS } from '@/lib/data/goalSelectionOptions';
import { Check } from 'lucide-react';
import StartHero from '@/components/start/StartHero';

const MAX_PRIMARY_GOALS = 2;
const MAX_SECONDARY_GOALS = 4;

/**
 * Keep the last ten digits of whatever was typed, pasted or autofilled. Chrome fills the
 * full "+91 79877 35322" into a field that already shows +91, and taking the first ten
 * digits of that left people with a mangled number they had to fix by hand.
 */
function toTenDigitMobile(raw: string): string {
  const digitsOnly = raw.replace(/\D/g, '');
  return digitsOnly.length > 10 ? digitsOnly.slice(-10) : digitsOnly;
}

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
  const nameRef = useRef<HTMLInputElement | null>(null);
  /**
   * The hero is a screen of its own, not a banner above the form. People arriving from
   * WhatsApp have already been sold the idea and only need the form.
   */
  const [showHero, setShowHero] = useState(!fromWhatsapp);

  const startAssessment = () => {
    setShowHero(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
    window.setTimeout(() => nameRef.current?.focus({ preventScroll: true }), 120);
  };

  // Pre-fill user data for WhatsApp users (already authenticated via magic link)
  useEffect(() => {
    if (!user || !fromWhatsapp) return;
    if (user.name) setName(user.name);
    if (user.age) setAge(String(user.age));
    if (user.gender) setGender(user.gender);
  }, [user, fromWhatsapp]);

  // Redirect existing authenticated users — skip when coming from WhatsApp
  useEffect(() => {
    if (!user) return;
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

        const dashRes = await fetch('/api/dashboard');
        if (!cancelled && dashRes.ok) {
          const dash = await dashRes.json();
          if (dash?.allowsDashboard) {
            router.replace('/dashboard');
            return;
          }
          const quizDone = Boolean(dash?.quizSubmitted) || Boolean(dash?.hasPrimaryReport);
          const bloodWorkDone =
            Boolean(dash?.bloodLab?.locked) || Boolean(dash?.bloodTest?.isCompleted);
          if (!quizDone) {
            router.replace('/quiz');
            return;
          }
          if (!bloodWorkDone) {
            router.replace('/funnel/blood-report');
            return;
          }
          router.replace('/funnel/48h');
          return;
        }
      } catch (error) {
        console.error('Error resolving start route:', error);
      }

      if (!cancelled) {
        router.replace('/funnel/blood-report');
      }
    };

    routeExistingUser();
    return () => {
      cancelled = true;
    };
  }, [user, router, fromWhatsapp]);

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
    } else if (primaryGoals.length < MAX_PRIMARY_GOALS) {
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
    } else if (secondaryGoals.length < MAX_SECONDARY_GOALS) {
      setGoals({
        primary_goals: primaryGoals,
        secondary_goals: [...secondaryGoals, goal],
      });
    }
  };

  const handleSubmitDetails = async () => {
    setErrorMessage('');

    const phoneNumber = normalizeIndianMobileToE164(mobile);
    if (!phoneNumber) {
      setErrorMessage('Please enter a valid 10-digit mobile number.');
      return;
    }

    const parsedAge = Number.parseInt(age.trim(), 10);

    setLoading(true);
    try {
      const response = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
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
        throw new Error(data?.error || 'Something went wrong. Please try again.');
      }

      if (data?.user) {
        login(data.user);
      }

      persistPrefillResponses();
      router.push('/quiz');
    } catch (error: any) {
      setErrorMessage(error?.message || 'Something went wrong. Please try again.');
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
      router.push('/quiz');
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

  const handleContinueHere = () => {
    persistPrefillResponses();
    router.push('/quiz');
  };

  return (
    <div className="min-h-screen" style={{ background: '#FFFFFF' }}>
      <Header currentPage="home" showLogin={false} />

      {showHero ? (
        <div style={{ paddingTop: 'var(--header-h)' }}>
          <StartHero onStart={startAssessment} />
        </div>
      ) : (
      <div
        className="mx-auto px-4 sm:px-6 py-10"
        style={{ maxWidth: '780px', paddingTop: 'calc(var(--header-h) + 40px)' }}
      >
        <h1 className="mb-1" style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: '32px', color: '#111111' }}>
          Start the questionnaire
        </h1>
        <p className="mb-8 text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>
          Share a few details to continue.
        </p>

        {errorMessage ? (
          <div className="mb-6 px-4 py-3 text-sm" style={{ background: '#FFF5F0', border: '1px solid #FF4800', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif', color: '#FF4800' }}>
            {errorMessage}
          </div>
        ) : null}

        <div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
              {/* Name */}
              <div className="sm:col-span-2">
                <label className="block text-sm font-semibold mb-2" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>Name</label>
                <input
                  ref={nameRef}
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
                      onChange={(e) => setMobile(toTenDigitMobile(e.target.value))}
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
                  Pick up to two primary goals and up to four secondary goals.
                </p>
                <div className="overflow-x-auto" style={{ border: '1px solid #DDD', borderRadius: '6px' }}>
                  <table className="w-full" style={{ borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: '#F4F4F4', borderBottom: '1px solid #DDD' }}>
                        <th className="text-left py-3 px-4 text-sm font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>Goal</th>
                        <th className="text-center py-3 px-4 text-sm font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>
                          Primary<br /><span className="text-xs font-normal" style={{ color: '#999' }}>(max 2)</span>
                        </th>
                        <th className="text-center py-3 px-4 text-sm font-semibold" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>
                          Secondary<br /><span className="text-xs font-normal" style={{ color: '#999' }}>(max {MAX_SECONDARY_GOALS})</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {GOAL_SELECTION_OPTIONS.map((goal, index) => {
                        const isPrimarySelected = goals.primary_goals.includes(goal);
                        const isSecondarySelected = goals.secondary_goals.includes(goal);
                        const isPrimaryDisabled = !isPrimarySelected && goals.primary_goals.length >= MAX_PRIMARY_GOALS;
                        const isSecondaryDisabled =
                          goals.primary_goals.includes(goal) ||
                          (!isSecondarySelected && goals.secondary_goals.length >= MAX_SECONDARY_GOALS);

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

              <div className="sm:col-span-2 flex justify-end pt-2">
                <button
                  onClick={fromWhatsapp ? handleWhatsappSubmit : handleSubmitDetails}
                  disabled={!canSubmitDetails || loading}
                  className="px-8 py-3 text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition"
                  style={{ background: '#111111', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                >
                  {loading ? 'Saving…' : 'Next →'}
                </button>
              </div>
          </div>
        </div>

      </div>
      )}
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

'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import LoginModal from '@/components/LoginModal';
import { useAuth } from '@/contexts/AuthContext';
import { ipdStateAllowsDashboard } from '@/lib/ipd/dashboardAccess';
import { Sparkles, FileText, HeartPulse, Stethoscope, ShieldCheck, ThumbsUp, Users, ChevronRight } from 'lucide-react';

export default function Home() {
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [loginRedirectPath, setLoginRedirectPath] = useState<string | undefined>(undefined);
  const [authenticatedCtaLabel, setAuthenticatedCtaLabel] = useState('Go to Dashboard');
  const { user } = useAuth();
  const router = useRouter();

  const resolveAuthenticatedHomeRoute = async (): Promise<{ path: string; label: string }> => {
    try {
      const ipdRes = await fetch('/api/ipd/status');
      if (ipdRes.ok) {
        const ipd = await ipdRes.json();
        if (ipdStateAllowsDashboard(ipd?.state)) {
          return { path: '/dashboard', label: 'Go to Dashboard' };
        }
      }
    } catch (error) {
      console.error('Error resolving CTA route from IPD status:', error);
    }

    try {
      const dashboardRes = await fetch('/api/dashboard');
      if (dashboardRes.ok) {
        const dash = await dashboardRes.json();
        const quizResponses = (dash?.quizResponses || {}) as Record<string, any>;
        const hasPrimaryQuizData = Object.keys(quizResponses).length > 0;
        const quizProgress = quizResponses.__lifestyle_progress__;
        const hasCompletedPrimaryQuiz =
          Boolean(quizProgress?.completed) || Boolean(dash?.hasPrimaryReport);
        const hasSecondaryQuizData = Object.keys(dash?.secondaryResponses || {}).length > 0;
        const hasProgressSignals =
          Boolean(dash?.report) ||
          Boolean(dash?.bloodLab?.locked) ||
          (Array.isArray(dash?.orders) && dash.orders.length > 0);

        if (hasPrimaryQuizData && !hasCompletedPrimaryQuiz) {
          return { path: '/quiz', label: 'Resume Questionnaire' };
        }

        if (hasCompletedPrimaryQuiz || hasSecondaryQuizData || hasProgressSignals) {
          return { path: '/funnel/48h', label: 'Continue Journey' };
        }
      }
    } catch (error) {
      console.error('Error resolving CTA route from dashboard data:', error);
    }

    return { path: '/start', label: 'Continue Journey' };
  };

  useEffect(() => {
    if (!user) {
      setAuthenticatedCtaLabel('Start Free Biology Quiz');
      return;
    }

    let cancelled = false;
    const resolveLabel = async () => {
      const resolved = await resolveAuthenticatedHomeRoute();
      if (!cancelled) {
        setAuthenticatedCtaLabel(resolved.label);
      }
    };

    resolveLabel();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handlePrimaryCta = async () => {
    if (!user) {
      router.push('/start');
      return;
    }

    const resolved = await resolveAuthenticatedHomeRoute();
    router.push(resolved.path);
  };

  return (
    <div style={{ background: '#f7f4ee' }} className="text-slate-800">
      <Header
        currentPage="home"
        onLoginClick={() => {
          setLoginRedirectPath(undefined);
          setIsLoginOpen(true);
        }}
      />
      <LoginModal
        isOpen={isLoginOpen}
        onClose={() => setIsLoginOpen(false)}
        redirectPath={loginRedirectPath}
      />

      {/* Hero Section - Screen 1: Landing Page */}
      <section id="hero" className="pt-32 md:pt-40 pb-16 md:pb-24 relative overflow-hidden">
        {/* Background Waves */}
        <div className="absolute inset-0 opacity-40">
          <div className="absolute w-64 md:w-96 h-64 md:h-96 rounded-full blur-3xl -top-20 -left-20 animate-pulse" style={{ background: '#e4ede7' }}></div>
          <div className="absolute w-64 md:w-96 h-64 md:h-96 rounded-full blur-3xl -bottom-20 -right-20 animate-pulse" style={{ background: '#efebe1' }}></div>
        </div>

        <div className="container mx-auto px-4 md:px-6 text-center relative z-10">
          <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-extrabold leading-tight mb-4 md:mb-6">
            Your Personalized<br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-green-900 to-green-700">
              Health Journey Starts Here
            </span>
          </h1>

          <p className="text-base sm:text-lg md:text-xl text-slate-600 max-w-2xl mx-auto mb-8 md:mb-10 px-2">
            Get your free biology quiz, personalized deficiency report, and 30-day nutrient plan tailored to your body.
          </p>

          {/* Scrolling Promotional Images */}
          <div className="mb-12 md:mb-16 overflow-hidden">
            <div className="flex gap-4 md:gap-6 animate-scroll-x">
              {[
                { title: 'Personalized Nutrient Plans', desc: 'Tailored to your biology' },
                { title: 'Free Deficiency Analysis', desc: 'Know what your body needs' },
                { title: '30-Day Supplement Kit', desc: 'Delivered to your doorstep' },
                { title: 'Expert Support', desc: 'Nutritionist guidance included' },
                { title: 'Blood Test Integration', desc: 'Clinical accuracy guaranteed' },
              ].map((promo, idx) => (
                <div key={idx} className="min-w-[260px] sm:min-w-[280px] md:min-w-[300px] bg-white/80 backdrop-blur-md rounded-2xl p-4 md:p-6 shadow-lg border border-slate-200">
                  <div className="w-12 h-12 md:w-16 md:h-16 rounded-full mx-auto mb-3 md:mb-4 flex items-center justify-center text-xl md:text-2xl font-bold text-white" style={{ background: '#1e4a30' }}>
                    {idx + 1}
                  </div>
                  <h3 className="font-bold text-base md:text-lg text-slate-900 mb-1 md:mb-2">{promo.title}</h3>
                  <p className="text-xs md:text-sm text-slate-600">{promo.desc}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-center gap-4 mb-12 md:mb-16 px-4">
            <button
              onClick={handlePrimaryCta}
              className="btn-primary px-6 md:px-8 py-3 md:py-4 text-white rounded-full font-semibold shadow-lg transition-all transform hover:-translate-y-1 text-base md:text-lg w-full sm:w-auto"
              style={{ background: '#1e4a30' }}
            >
              {user ? authenticatedCtaLabel : 'Start Free Biology Quiz'}
            </button>
          </div>
        </div>
      </section>

      {/* Stats Bar */}
      <section className="flex justify-center mb-12 md:mb-20 px-4">
        <div className="flex flex-wrap justify-center gap-4 md:gap-6 p-4 md:p-6 rounded-2xl md:rounded-3xl shadow-sm w-full max-w-4xl border" style={{ background: 'rgba(255,255,255,0.7)', borderColor: '#d8d1c2' }}>
          <div className="text-center px-3 md:px-6 flex-1 min-w-[140px] sm:min-w-0">
            <Sparkles className="w-6 h-6 md:w-8 md:h-8 mx-auto mb-2" style={{ color: '#1e4a30' }} />
            <h3 className="text-xl md:text-2xl font-bold" style={{ color: '#1c2b1f' }}>120+</h3>
            <p className="text-xs md:text-sm" style={{ color: '#6b7f71' }}>AI Insights Generated</p>
          </div>
          <div className="text-center px-3 md:px-6 flex-1 min-w-[140px] sm:min-w-0">
            <FileText className="w-6 h-6 md:w-8 md:h-8 mx-auto mb-2" style={{ color: '#1e4a30' }} />
            <h3 className="text-xl md:text-2xl font-bold" style={{ color: '#1c2b1f' }}>80+</h3>
            <p className="text-xs md:text-sm" style={{ color: '#6b7f71' }}>Reports Uploaded</p>
          </div>
          <div className="text-center px-3 md:px-6 flex-1 min-w-[140px] sm:min-w-0">
            <HeartPulse className="w-6 h-6 md:w-8 md:h-8 mx-auto mb-2" style={{ color: '#b85c35' }} />
            <h3 className="text-xl md:text-2xl font-bold" style={{ color: '#1c2b1f' }}>92%</h3>
            <p className="text-xs md:text-sm" style={{ color: '#6b7f71' }}>Avg Health Score</p>
          </div>
          <div className="text-center px-3 md:px-6 flex-1 min-w-[140px] sm:min-w-0">
            <Stethoscope className="w-6 h-6 md:w-8 md:h-8 mx-auto mb-2" style={{ color: '#1e4a30' }} />
            <h3 className="text-xl md:text-2xl font-bold" style={{ color: '#1c2b1f' }}>300+</h3>
            <p className="text-xs md:text-sm" style={{ color: '#6b7f71' }}>Symptoms Checked</p>
          </div>
        </div>
      </section>

      {/* Screen 2: Know the Process Section */}
      <section id="process" className="py-12 md:py-20" style={{ background: '#efebe1' }}>
        <div className="container mx-auto px-4 md:px-6">
          <div className="text-center mb-10 md:mb-16">
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-slate-900 mb-3 md:mb-4">
              Know the Process Before You Start
            </h2>
            <p className="text-base md:text-lg text-slate-600">
              Your Health Journey — No Hidden Steps.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-6 md:gap-4 relative">
            {/* Connecting Line (Desktop) */}
            <div className="hidden md:block absolute top-12 left-0 w-full h-0.5 z-0 transform -translate-y-1/2" style={{ background: '#d8d1c2' }}></div>

            {/* Step 1 */}
            <div className="relative z-10 flex flex-col items-center text-center group">
              <div className="w-12 h-12 rounded-full bg-white border-4 flex items-center justify-center font-bold text-xl mb-3 md:mb-4 shadow-md group-hover:scale-110 transition-transform" style={{ borderColor: '#1e4a30', color: '#1e4a30' }}>
                1
              </div>
              <h3 className="font-bold text-base md:text-lg mb-2">Lifestyle & Health Questions</h3>
              <p className="text-xs md:text-sm text-slate-500 px-2">
                Help us understand your goals, symptoms, and daily patterns. (1 min)
              </p>
            </div>

            {/* Step 2 */}
            <div className="relative z-10 flex flex-col items-center text-center group">
              <div className="w-12 h-12 rounded-full bg-white border-4 flex items-center justify-center font-bold text-xl mb-3 md:mb-4 shadow-md group-hover:scale-110 transition-transform" style={{ borderColor: '#1e4a30', color: '#1e4a30' }}>
                2
              </div>
              <h3 className="font-bold text-base md:text-lg mb-2">Free Deficiency Report</h3>
              <p className="text-xs md:text-sm text-slate-500 px-2">
                Receive a preliminary analysis, body score & brief nutrient plan.
              </p>
            </div>

            {/* Step 3 */}
            <div className="relative z-10 flex flex-col items-center text-center group">
              <div className="w-12 h-12 rounded-full bg-white border-4 flex items-center justify-center font-bold text-xl mb-3 md:mb-4 shadow-md group-hover:scale-110 transition-transform" style={{ borderColor: '#b85c35', color: '#b85c35' }}>
                3
              </div>
              <h3 className="font-bold text-base md:text-lg mb-2">Unlock Full Plan</h3>
              <p className="text-xs md:text-sm text-slate-500 px-2">
                Access complete evaluation and get your personalized 30-day kit.
              </p>
            </div>

            {/* Step 4 */}
            <div className="relative z-10 flex flex-col items-center text-center group">
              <div className="w-12 h-12 rounded-full bg-white border-4 flex items-center justify-center font-bold text-xl mb-3 md:mb-4 shadow-md group-hover:scale-110 transition-transform" style={{ borderColor: '#b85c35', color: '#b85c35' }}>
                4
              </div>
              <h3 className="font-bold text-base md:text-lg mb-2">Blood Test & Final Inputs</h3>
              <p className="text-xs md:text-sm text-slate-500 px-2">
                Refine your exact nutrient dosing and complete your final plan.
              </p>
            </div>

            {/* Step 5 */}
            <div className="relative z-10 flex flex-col items-center text-center group sm:col-span-2 md:col-span-1">
              <div className="w-12 h-12 rounded-full text-white font-bold text-xl mb-3 md:mb-4 shadow-md group-hover:scale-110 transition-transform flex items-center justify-center" style={{ background: '#1e4a30' }}>
                5
              </div>
              <h3 className="font-bold text-base md:text-lg mb-2">Delivery of Your Kit</h3>
              <p className="text-xs md:text-sm text-slate-500 px-2">
                Finalized personalized plan with exact dosing delivered to your doorstep.
              </p>
            </div>
          </div>

          <div className="text-center mt-8 md:mt-12">
            <Link
              // href="/quiz"
              href="/start"
              className="inline-flex items-center gap-2 font-semibold transition"
              style={{ color: '#1e4a30' }}
            >
              Start Your Journey Now <ChevronRight size={20} />
            </Link>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="py-12 md:py-24 relative" style={{ background: '#f7f4ee' }}>
        <div className="container mx-auto px-4 md:px-6 text-center">
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-slate-900 mb-8 md:mb-12">Why Uveraa?</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6 md:gap-10">
            <div className="feature-card glass-upgrade p-6 md:p-8 rounded-2xl md:rounded-3xl">
              <Image
                src="/feature-health-track.png"
                alt="Smart Tracking"
                width={90}
                height={90}
                className="feature-img mx-auto mb-4 rounded-2xl border-3 border-cyan-200/15 shadow-md w-16 h-16 md:w-20 md:h-20 object-cover"
              />
              <h3 className="text-lg md:text-xl font-bold mb-2 md:mb-3">Smart Health Tracking</h3>
              <p className="text-sm md:text-base text-slate-600">Monitor vitals, symptoms and logs instantly with AI.</p>
            </div>

            <div className="feature-card glass-upgrade p-6 md:p-8 rounded-2xl md:rounded-3xl">
              <Image
                src="/feature-ai-insight.png"
                alt="AI Insights"
                width={90}
                height={90}
                className="feature-img mx-auto mb-4 rounded-2xl border-3 border-cyan-200/15 shadow-md w-16 h-16 md:w-20 md:h-20 object-cover"
              />
              <h3 className="text-lg md:text-xl font-bold mb-2 md:mb-3">AI Medical Insights</h3>
              <p className="text-sm md:text-base text-slate-600">Simple interpretations & suggestions based on your patterns.</p>
            </div>

            <div className="feature-card glass-upgrade p-6 md:p-8 rounded-2xl md:rounded-3xl sm:col-span-2 md:col-span-1">
              <Image
                src="/feature-upload.png"
                alt="Report Upload"
                width={90}
                height={90}
                className="feature-img mx-auto mb-4 rounded-2xl border-3 border-cyan-200/15 shadow-md w-16 h-16 md:w-20 md:h-20 object-cover"
              />
              <h3 className="text-lg md:text-xl font-bold mb-2 md:mb-3">Report Upload System</h3>
              <p className="text-sm md:text-base text-slate-600">Upload medical reports & get clean summaries (simulated).</p>
            </div>
          </div>
        </div>
      </section>

      {/* AI Scan Panel */}
      <section id="scan-panel" className="py-12 md:py-24" style={{ background: '#fff' }}>
        <div className="container mx-auto px-4 md:px-6">
          <div className="flex flex-col lg:flex-row items-center gap-8 md:gap-16">
            <div className="lg:w-1/2 w-full text-center lg:text-left">
              <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-3 md:mb-4">AI Scan Panel</h2>
              <p className="text-base md:text-lg text-slate-600 mb-4 md:mb-6">
                Upload any medical scan and get AI-powered pattern analysis.
              </p>
              <ul className="space-y-2 md:space-y-3 text-base md:text-lg">
                <li>✔ Smart Scan Detection</li>
                <li>✔ Pathology Pattern Insights</li>
                <li>✔ High Precision Breakdown</li>
                <li>✔ Fast & Secure Processing</li>
              </ul>
            </div>

            <div className="lg:w-1/2 flex justify-center relative w-full">
              <div className="scan-illustration w-full max-w-[280px] sm:max-w-[320px] md:max-w-[380px] lg:w-96 h-[280px] sm:h-[320px] md:h-[380px] lg:h-96 p-3 md:p-4 rounded-2xl md:rounded-3xl bg-white/15 backdrop-blur-xl border-2 border-cyan-400/35 shadow-[0_0_25px_rgba(0,200,255,0.35),inset_0_0_18px_rgba(0,180,255,0.25)] flex items-center justify-center">
                <Image
                  src="/scan-panel.JPEG"
                  alt="AI Scan Panel"
                  width={350}
                  height={350}
                  className="ai-scan-img rounded-xl md:rounded-2xl object-cover border-3 border-cyan-400/35 w-full h-full"
                />
              </div>
              <div className="scan-glow absolute w-full max-w-[280px] sm:max-w-[320px] md:max-w-[380px] lg:w-96 h-[280px] sm:h-[320px] md:h-[380px] lg:h-96 rounded-2xl md:rounded-3xl bg-[radial-gradient(circle,rgba(0,200,255,0.5),transparent_70%)] blur-3xl -z-10 opacity-60"></div>
            </div>
          </div>
        </div>
      </section>

      {/* AI Assistant */}
      <section id="assistant" className="py-12 md:py-24" style={{ background: '#efebe1' }}>
        <div className="container mx-auto px-4 md:px-6 flex flex-col lg:flex-row items-center gap-8 md:gap-12">
          <div className="lg:w-1/2 w-full text-center lg:text-left">
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-4 md:mb-6">AI Health Assistant</h2>
            <p className="text-base md:text-lg text-slate-600 mb-4 md:mb-6">
              Ask health questions, check symptoms and get instant AI responses.
            </p>
            <ul className="space-y-3 md:space-y-4 text-slate-700 flex flex-col items-center lg:items-start">
              <li className="assistant-line px-4 py-2 md:py-3 rounded-xl w-full sm:w-fit" style={{ background: '#e4ede7' }}>✔ Symptom Checker</li>
              <li className="assistant-line px-4 py-2 md:py-3 rounded-xl w-full sm:w-fit" style={{ background: '#e4ede7' }}>✔ Diet Suggestions</li>
              <li className="assistant-line px-4 py-2 md:py-3 rounded-xl w-full sm:w-fit" style={{ background: '#e4ede7' }}>✔ Fitness Guidance</li>
              <li className="assistant-line px-4 py-2 md:py-3 rounded-xl w-full sm:w-fit" style={{ background: '#e4ede7' }}>✔ Report Summaries</li>
            </ul>
          </div>

          <div className="lg:w-1/2 flex justify-center w-full">
            <Image
              src="/ai-assistant-illustration.png"
              alt="AI Assistant"
              width={300}
              height={300}
              className="ai-assistant-img rounded-2xl md:rounded-3xl shadow-[0_12px_32px_rgba(0,160,255,0.35)] border-3 border-cyan-400/35 object-cover w-full max-w-[250px] sm:max-w-[280px] md:max-w-[300px] h-auto"
            />
          </div>
        </div>
      </section>

      {/* Trust Section */}
      <section className="text-center py-12 md:py-24 px-4">
        <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-8 md:mb-12">Trusted Healthcare Experience</h2>

        <div className="flex flex-wrap justify-center gap-4 md:gap-6">
          <div className="trust-card w-full sm:w-64 p-6 md:p-8 rounded-2xl md:rounded-3xl shadow-sm border" style={{ background: 'rgba(255,255,255,0.75)', borderColor: '#d8d1c2' }}>
            <ShieldCheck className="w-6 h-6 md:w-8 md:h-8 mx-auto mb-2 md:mb-3" style={{ color: '#1e4a30' }} />
            <h3 className="text-lg md:text-xl font-bold mb-1 md:mb-2">Secure Encryption</h3>
            <p className="text-sm md:text-base text-slate-600">Your medical data stays fully protected.</p>
          </div>

          <div className="trust-card w-full sm:w-64 p-6 md:p-8 rounded-2xl md:rounded-3xl shadow-sm border" style={{ background: 'rgba(255,255,255,0.75)', borderColor: '#d8d1c2' }}>
            <ThumbsUp className="w-6 h-6 md:w-8 md:h-8 mx-auto mb-2 md:mb-3" style={{ color: '#1e4a30' }} />
            <h3 className="text-lg md:text-xl font-bold mb-1 md:mb-2">Fast Responses</h3>
            <p className="text-sm md:text-base text-slate-600">AI health suggestions in under 3 seconds.</p>
          </div>

          <div className="trust-card w-full sm:w-64 p-6 md:p-8 rounded-2xl md:rounded-3xl shadow-sm border" style={{ background: 'rgba(255,255,255,0.75)', borderColor: '#d8d1c2' }}>
            <Users className="w-6 h-6 md:w-8 md:h-8 mx-auto mb-2 md:mb-3" style={{ color: '#1e4a30' }} />
            <h3 className="text-lg md:text-xl font-bold mb-1 md:mb-2">1,200+ Patients</h3>
            <p className="text-sm md:text-base text-slate-600">People who rely on Uveraa daily.</p>
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="py-12 md:py-24" style={{ background: '#f7f4ee' }}>
        <div className="container mx-auto px-4 md:px-6 text-center">
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-4 md:mb-6">Get in Touch</h2>
          <p className="text-base md:text-lg text-slate-600 max-w-lg mx-auto mb-6 md:mb-10">
            Have questions? Want to collaborate? We're here to help.
          </p>
          <button className="btn-primary px-8 md:px-10 py-3 md:py-4 text-white rounded-full font-semibold shadow-lg text-base md:text-lg" style={{ background: '#1e4a30' }}>
            Contact Us
          </button>
        </div>
      </section>

      <Footer />
    </div>
  );
}

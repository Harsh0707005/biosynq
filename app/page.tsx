'use client';

import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { ipdStateAllowsDashboard } from '@/lib/ipd/dashboardAccess';
import {
  ChevronRight,
  ChevronDown,
  Star,
  Check,
  ArrowRight,
  Zap,
  Brain,
  Moon,
  Dumbbell,
  ShieldCheck,
  FlaskConical,
  Award,
  BadgeCheck,
  TestTube,
  Stethoscope,
  ChevronUp,
} from 'lucide-react';

/* ─── Colour tokens ─────────────────────────────────────────────── */
const C = {
  orange:   '#F96332',
  orangeHover: '#e5521e',
  orangeLight: '#FFF0EA',
  dark:     '#111111',
  darkCard: '#1A1A1A',
  darkBorder: '#2A2A2A',
  cream:    '#FAF7F2',
  cream2:   '#F2EDE4',
  white:    '#FFFFFF',
  text:     '#1A1A1A',
  muted:    '#6B6B6B',
  border:   '#E5E0D8',
};

/* ─── Types ──────────────────────────────────────────────────────── */
type FaqItem = { q: string; a: string };

/* ─── Small reusable components ─────────────────────────────────── */
function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-sm font-medium hover:opacity-70 transition-opacity" style={{ color: C.dark }}>
      {children}
    </Link>
  );
}

function SectionLabel({ children, light }: { children: React.ReactNode; light?: boolean }) {
  return (
    <p className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: light ? 'rgba(255,255,255,0.5)' : C.orange }}>
      {children}
    </p>
  );
}

function BodyCoveredCard({ iconSrc, title, desc }: { iconSrc: string; title: string; desc: string }) {
  return (
    <div className="flex flex-col p-7 rounded-3xl" style={{ background: '#F7E8D4', minHeight: '320px' }}>
      {/* Icon box */}
      <div className="w-24 h-24 rounded-2xl flex items-center justify-center mb-6" style={{ background: '#F04D23' }}>
        <Image src={iconSrc} alt={title} width={52} height={52} unoptimized className="object-contain" style={{ filter: 'brightness(0) saturate(100%) invert(80%) sepia(60%) saturate(500%) hue-rotate(5deg) brightness(105%)' }} />
      </div>
      {/* Title */}
      <p className="text-2xl font-bold leading-tight mb-4" style={{ color: '#F04D23' }}>{title}</p>
      {/* Desc */}
      <p className="text-sm leading-relaxed" style={{ color: '#F04D23' }}>{desc}</p>
    </div>
  );
}

function SymptomCard({
  title,
  badge,
  desc,
  orange,
}: {
  title: string;
  badge: string;
  desc: string;
  orange?: boolean;
}) {
  const bg = orange ? '#F04D23' : '#222220';
  return (
    <div className="rounded-3xl p-7 flex flex-row h-full gap-5" style={{ background: bg }}>
      {/* Left — text content */}
      <div className="flex flex-col flex-1 min-w-0">
        <p className="text-3xl md:text-4xl font-black leading-tight text-white mb-5">{title}</p>
        <p className="text-base font-bold mb-3 text-white">{badge}</p>
        <p className="text-base leading-relaxed text-white opacity-80">{desc}</p>
      </div>
      {/* Right — arrow circle */}
      <div className="flex-shrink-0 flex items-start pt-1">
        <div className="w-12 h-12 rounded-full flex items-center justify-center" style={{ background: 'rgb(251, 241, 226)' }}>
          <Image src="/arrow-down.svg" alt="↓" width={14} height={22} unoptimized />
        </div>
      </div>
    </div>
  );
}

function FailCard({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="p-8 rounded-3xl border" style={{ background: '#FDFAF6', borderColor: '#E0DADA' }}>
      <p className="font-bold text-xl mb-3" style={{ color: '#111111' }}>{title}</p>
      <p className="text-base leading-relaxed" style={{ color: '#6B6B6B' }}>{desc}</p>
    </div>
  );
}

function HowItWorksCard({
  num,
  title,
  desc,
  bgSvg,
  overlaySvg,
}: {
  num: string;
  title: string;
  desc: string;
  bgSvg: string;
  overlaySvg?: string;
}) {
  return (
    <div className="relative rounded-2xl overflow-hidden min-h-[220px]">
      <Image src={bgSvg} alt={title} fill unoptimized className={overlaySvg ? 'object-cover' : 'object-contain'} />
      {overlaySvg && (
        <>
          {/* fading overlay */}
          <div className="absolute inset-0" style={{ background: 'rgba(30,30,30,0.72)', zIndex: 1 }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={overlaySvg}
            alt=""
            style={{ position: 'absolute', bottom: '-20%', left: '15%', width: '50%', height: '80%', objectFit: 'contain', objectPosition: 'bottom left', zIndex: 2 }}
          />
        </>
      )}
    </div>
  );
}

function TestimonialCard({
  name,
  location,
  text,
  stars,
  avatar,
}: {
  name: string;
  location: string;
  text: string;
  stars: number;
  avatar: string;
}) {
  return (
    <div className="rounded-2xl p-6 flex flex-col shrink-0" style={{ background: '#FFFFFF', border: '1.5px solid #FF4800', width: '420px', minHeight: '260px' }}>
      {/* Stars */}
      <div className="flex gap-1 mb-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <Star key={i} size={18} fill={i < stars ? '#FF4800' : 'none'} stroke={i < stars ? '#FF4800' : '#CCC'} />
        ))}
      </div>
      {/* Review text */}
      <p className="text-sm leading-relaxed flex-1 mb-5" style={{ color: '#222' }}>{text}</p>
      {/* Divider — 3× wider */}
      <div className="w-36 border-t-2 mb-5" style={{ borderColor: '#111' }} />
      {/* Author */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full overflow-hidden flex-shrink-0">
          <Image src={avatar} alt={name} width={40} height={40} unoptimized className="object-cover w-full h-full" />
        </div>
        <div>
          <p className="text-sm font-bold" style={{ color: '#111' }}>{name}</p>
          <p className="text-xs" style={{ color: '#888' }}>{location}</p>
        </div>
      </div>
    </div>
  );
}

function FaqRow({ item }: { item: FaqItem }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b py-4 cursor-pointer" style={{ borderColor: C.border }} onClick={() => setOpen(!open)}>
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm font-medium" style={{ color: C.text }}>{item.q}</p>
        {open ? <ChevronUp size={16} style={{ color: C.muted, flexShrink: 0 }} /> : <ChevronDown size={16} style={{ color: C.muted, flexShrink: 0 }} />}
      </div>
      {open && (
        <p className="text-xs leading-relaxed mt-3" style={{ color: C.muted }}>{item.a}</p>
      )}
    </div>
  );
}

/* ─── Data ───────────────────────────────────────────────────────── */
const BODY_CARDS = [
  {
    iconSrc: '/icon-energy.svg',
    title: 'Energy',
    desc: 'Sustained vitality throughout the day, no afternoon crashes.',
  },
  {
    iconSrc: '/icon-mind.svg',
    title: 'Memory & Focus',
    desc: 'Cognitive clarity, mental sharpness and deeper concentration.',
  },
  {
    iconSrc: '/icon-sleep.svg',
    title: 'Better Sleep',
    desc: 'Deep rest and restorative recovery every night.',
  },
  {
    iconSrc: '/icon-strength.svg',
    title: 'Recovery & Strength',
    desc: 'Post-workout repair and sustained muscle health.',
  },
];

const SYMPTOMS = [
  {
    title: 'Constant Fatigue',
    badge: 'B12 / Iron Deficiency',
    desc: 'You think: "I\'m working too hard." Your body says: "I can\'t produce enough red blood cells to carry oxygen."',
    orange: true,
  },
  {
    title: "Can't Sleep / Brain Fog",
    badge: 'Magnesium Gap',
    desc: "You think: I'm too stressed. Your body says: I need magnesium for neurotransmitter regulation and sleep-wake cycles.",
    orange: false,
    tall: true,
  },
  {
    title: 'Weight Resistance',
    badge: 'Nutrient Malabsorption',
    desc: 'You think: My metabolism is broken. Your body says: Fix digestion and absorption first.',
    orange: true,
  },
  {
    title: 'Hair Loss / Dull Skin',
    badge: 'Zinc / Collagen Deficit',
    desc: "You think: Bad genetics. Your body says: I'm missing the building blocks for hair growth and skin regeneration.",
    orange: false,
  },
  {
    title: 'Irregular Cycles',
    badge: 'Iodine / Selenium Gap',
    desc: "You think: This is normal for me. Your body says: My thyroid and endocrine system need specific trace minerals.",
    orange: true,
  },
  {
    title: 'Anxiety & Mood Swings',
    badge: 'Vitamin D / Omega-3',
    desc: "You think: I need therapy. Your body says: I'm missing key nutrients that regulate serotonin and dopamine.",
    orange: false,
  },
];

const FAIL_CARDS = [
  {
    title: 'The Guesswork Problem',
    desc: "You're taking supplements without knowing if you actually need them. Generic dosages assume everyone is the same.",
  },
  {
    title: 'The Bottle Chaos',
    desc: '5–6 bottles to manage. Confusing schedules. Hard to stay consistent. You forget, skip, or give up.',
  },
  {
    title: 'The Stagnation Problem',
    desc: 'Consistent for 3 months. Zero difference. Your plan never evolves. Same dosages forever.',
  },
  {
    title: 'The Fragmentation Problem',
    desc: 'No one sees your whole body as an integrated system. Energy one month, sleep issues another.',
  },
  {
    title: 'The Abandonment Problem',
    desc: "No support. No check-ins. No one helping you stay consistent. Generic advice doesn't stick.",
  },
  {
    title: 'The Generic Plan Problem',
    desc: "Your doctor doesn't know the right dosage for YOU specifically. Neither do you.",
  },
];

const HOW_IT_WORKS = [
  { num: '01', title: 'Understand You',    desc: 'Answer a short science-backed questionnaire about your lifestyle, symptoms, and goals.', bgSvg: '/how-1.svg' },
  { num: '02', title: 'Build Your Stack',  desc: 'Our AI maps your inputs to nutrient gaps and builds a precise, non-overlapping supplement stack.', bgSvg: '/how-2.svg' },
  { num: '03', title: 'Doctors Review',    desc: 'A qualified physician reviews your profile and validates the recommendation before you receive it.', bgSvg: '/how-3.svg' },
  { num: '04', title: 'Track & Support',   desc: 'Log symptoms, energy, and sleep weekly. We refine your stack as your body responds.', bgSvg: '/how-4.svg' },
  { num: '05', title: 'Improve With Data', desc: 'Monthly blood markers and symptom trends drive continuous optimization of your plan.', bgSvg: '/how-5.svg' },
];

const EVERYTHING_YOU_GET = [
  '30-day personalized supplement kit (daily pre-measured sachets)',
  'Body Score tracking across 6 health dimensions',
  'Expert guidance via WhatsApp + dashboard support',
  '30-day money-back guarantee',
  'Complete health report with deficiency breakdown',
  'Monthly plan refinement based on your progress',
  'Access to health insights & quarterly interpretations',
];

const TESTIMONIALS = [
  {
    name: 'Rahul M., 32',
    location: 'Delhi | Software Engineer',
    text: '"My energy stabilized in week 2. I wasn\'t expecting that. By Day 30, my sleep improved too. This isn\'t just supplements — it\'s actually personalized."',
    stars: 5,
    avatar: '/avatar-rahul.svg',
  },
  {
    name: 'Nisha S., 28',
    location: 'Mumbai | Nutritionist',
    text: '"First time I\'ve seen my actual deficiencies in writing with clinical backing. Makes sense now. The sachet format made me actually consistent for once."',
    stars: 5,
    avatar: '/avatar-nisha.svg',
  },
  {
    name: 'Dr. Priya K.',
    location: 'Bangalore | General Physician',
    text: '"My doctor was impressed. She said this is the first time her patient showed up with actual data and measurable improvements. The refinement every month matters."',
    stars: 5,
    avatar: '/avatar-priya.svg',
  },
  {
    name: 'Vikram J., 35',
    location: 'Bangalore | Fitness Coach',
    text: '"I actually take these. The sachet format is genius. No bottles, no confusion. Just take and move on. My PCOS cycle has been regular."',
    stars: 5,
    avatar: '/avatar-vikram.svg',
  },
];

const STANDARDS = [
  { iconSrc: '/std-gmp.svg',    label: 'GMP Certified',      desc: 'Good Manufacturing Practice standards for supplement production.' },
  { iconSrc: '/std-science.svg', label: 'Science-Based',     desc: 'Formulations backed by peer-reviewed clinical research.' },
  { iconSrc: '/std-who.svg',    label: 'WHO Guidelines',     desc: 'Compliance with World Health Organization standards.' },
  { iconSrc: '/std-fssai.svg',  label: 'FSSAI Approved',     desc: 'Food Safety and Standards Authority of India compliance.' },
  { iconSrc: '/std-third.svg',  label: 'Third Party Tested', desc: 'All supplements independently tested for potency and purity.' },
  { iconSrc: '/std-doctor.svg', label: 'Doctor Reviewed',    desc: 'Every protocol clinically validated by medical professionals.' },
];

const COMPARISON_ROWS = [
  { feature: 'Personalization',        us: 'Built for YOUR biology',          col2: 'Generic dosage',         col3: 'Professional but static',      col4: 'Depends on expert knowledge' },
  { feature: 'Blood Work Integration', us: 'Core foundation',                 col2: 'N/A',                    col3: 'Sometimes used',               col4: 'Rarely integrated' },
  { feature: 'Format',                 us: 'Pre-measured daily sachets',      col2: '5–6 bottles',            col3: 'Your responsibility',          col4: 'Self-managed chaos' },
  { feature: 'Monthly Evolution',      us: 'Plan adapts every month',         col2: 'Same forever',           col3: 'One-time only',                col4: 'Rarely refined' },
  { feature: 'Progress Tracking',      us: 'Body Score + dashboard',          col2: 'You guess',              col3: 'Manual tracking',              col4: 'Inconsistent' },
  { feature: 'Support',                us: 'Expert WhatsApp + monthly check-in', col2: 'None',               col3: 'One follow-up maybe',          col4: 'Limited' },
  { feature: 'Price',                  us: '₹1,500–₹3,500/month',            col2: '₹800–₹2,000',           col3: '₹5,000–₹15,000 (one-time)',   col4: '₹3,000–₹8,000/month' },
  { feature: 'Clinical Rigor',         us: 'Doctor-reviewed protocols',       col2: 'No medical oversight',  col3: 'Doctor-backed but static',     col4: 'Variable expertise' },
  { feature: 'Consistency Rate',       us: '73% Month 3 renewal',             col2: '~25% completion',       col3: '~40% completion',              col4: '~35% completion' },
];

const FAQS: FaqItem[] = [
  { q: "Do I really need blood work?", a: "No — blood work is optional for the base plan. It helps us refine dosing but you can start with the symptom questionnaire alone." },
  { q: "How long until I see results?", a: "Most users notice changes in energy and sleep within 2–3 weeks. Full benefits typically unfold over 60–90 days of consistent use." },
  { q: "Can I pause or cancel anytime?", a: "Yes. You can pause, skip, or cancel your subscription with zero penalties at any time from your dashboard." },
  { q: "How does the monthly review work?", a: "Every 30 days we send a short check-in questionnaire. Your answers update your stack formula automatically — no extra charges." },
  { q: "Can I cancel or see a refund?", a: "We offer a 30-day money-back guarantee, no questions asked. If it doesn't work for you, we refund in full." },
  { q: "Is the recommendation fully AI or human reviewed?", a: "Both. AI generates the initial stack; a qualified physician reviews every recommendation before it ships." },
  { q: "Is the regimen/supplements friendly?", a: "Absolutely. All formulations are vegetarian-friendly and free from common allergens. We flag any potential interactions." },
  { q: "Can I take this with my current medication?", a: "Our physician review step checks for interactions. That said, always consult your primary doctor for medications." },
  { q: "What's the dosing range?", a: "Dosing is customized to your body weight, deficiency severity, and symptom load. It is reviewed by a doctor before dispatch." },
];

/* ─── Main Component ─────────────────────────────────────────────── */
export default function Home() {
  const { user } = useAuth();
  const router = useRouter();
  const [ctaLabel, setCtaLabel] = useState('Begin Your Personalization');
  const scrollRef = useRef<HTMLDivElement>(null);

  const resolveRoute = async (): Promise<{ path: string; label: string }> => {
    try {
      const ipdRes = await fetch('/api/ipd/status');
      if (ipdRes.ok) {
        const ipd = await ipdRes.json();
        if (ipdStateAllowsDashboard(ipd?.state)) return { path: '/dashboard', label: 'Go to Dashboard' };
      }
    } catch {}

    try {
      const dashRes = await fetch('/api/dashboard');
      if (dashRes.ok) {
        const dash = await dashRes.json();
        const quizResponses = (dash?.quizResponses || {}) as Record<string, unknown>;
        const hasPrimary = Object.keys(quizResponses).length > 0;
        const completed = Boolean(quizResponses.__lifestyle_progress__ && (quizResponses.__lifestyle_progress__ as Record<string, unknown>).completed) || Boolean(dash?.hasPrimaryReport);
        if (hasPrimary && !completed) return { path: '/quiz', label: 'Resume Questionnaire' };
        if (completed) return { path: '/funnel/48h', label: 'Continue Journey' };
      }
    } catch {}

    return { path: '/start', label: 'Begin Your Personalization' };
  };

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    resolveRoute().then(({ label }) => { if (!cancelled) setCtaLabel(label); });
    return () => { cancelled = true; };
  }, [user]);

  const handleCta = async () => {
    if (!user) { router.push('/start'); return; }
    const { path } = await resolveRoute();
    router.push(path);
  };

  /* auto-scroll testimonials */
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let frame: number;
    const tick = () => {
      el.scrollLeft += 0.5;
      if (el.scrollLeft >= el.scrollWidth - el.clientWidth) el.scrollLeft = 0;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div style={{ background: C.cream, color: C.text, fontFamily: "'Host Grotesk', sans-serif" }}>

      {/* ── NAV ─────────────────────────────────────────────────────── */}
      <nav
        className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-6 md:px-12 h-16"
        style={{ background: 'rgba(250,247,242,0.92)', backdropFilter: 'blur(10px)', borderBottom: `1px solid ${C.border}` }}
      >
        <Link href="/" className="flex items-center gap-2">
          <Image src="/uveraa-logo.png" alt="uveraa" width={56} height={56} className="object-contain" />
          <span className="font-bold" style={{ color: C.dark, fontSize: '2.88rem', lineHeight: '56px', marginTop: '-8.4px' }}>uveraa</span>
        </Link>
        <div className="hidden md:flex items-center gap-8">
          <NavLink href="#focus">Focus Areas</NavLink>
          <NavLink href="#how-it-works">How It Works</NavLink>
          <NavLink href="#testimonials">Testimonials</NavLink>
          <NavLink href="#faq">FAQ</NavLink>
        </div>
        <button
          onClick={handleCta}
          className="text-sm font-semibold px-5 py-2 rounded-full text-white transition-colors"
          style={{ background: C.orange }}
        >
          Get Started
        </button>
      </nav>

      {/* ── HERO ─────────────────────────────────────────────────────── */}
      <section
        className="pt-16 min-h-screen flex items-center relative overflow-hidden"
        style={{ background: C.orange }}
      >
        {/* Full-bleed background photo */}
        <Image
          src="/hero-packets.svg"
          alt=""
          fill
          priority
          unoptimized
          className="object-cover object-right"
          sizes="100vw"
        />
        {/* Left-side fade so text stays legible */}
        <div className="absolute inset-0" style={{ background: 'linear-gradient(to right, rgba(249,99,50,0.92) 0%, rgba(249,99,50,0.80) 45%, rgba(249,99,50,0.10) 75%, transparent 100%)' }} />

        <div className="container mx-auto px-6 md:px-12 py-28 relative z-10">
          {/* Left — text */}
          <div className="max-w-lg text-white ml-[5%]">
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-black leading-tight mb-6">
              Stop Guessing<br />Supplements..
            </h1>
            <p className="text-base md:text-lg max-w-md mb-8 leading-relaxed" style={{ color: C.white }}>
              Personalised body supplement packs built from your biology — advanced monthly scientific AI‑backed intake analysis.
            </p>
            <div className="flex items-center gap-4 flex-wrap">
              <button
                onClick={handleCta}
                className="px-7 py-3.5 rounded-full font-bold text-base md:text-lg"
                style={{ background: C.white, color: C.orange }}
              >
                {ctaLabel}
              </button>
              <Link href="#how-it-works" className="flex items-center gap-1.5 text-sm font-medium hover:opacity-80 transition-opacity" style={{ color: C.white }}>
                and how it works <ChevronRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ── YOUR ENTIRE BODY COVERED ─────────────────────────────────── */}
      <section id="focus" className="py-20" style={{ background: '#FAF7F2' }}>
        {/* Heading — constrained */}
        <div className="text-center mb-14 px-6 md:px-12">
          <h2 className="text-3xl md:text-5xl font-bold mb-5" style={{ color: C.dark }}>Your entire body — covered</h2>
          <p className="text-base md:text-lg max-w-2xl mx-auto leading-relaxed" style={{ color: C.muted }}>
            We solve real problems all at once — because your body is one integrated system. With a scientific, informed approach backed by blood work and clinical expertise.
          </p>
        </div>

        {/* Full-width marquee — no container constraint */}
        <div className="w-full overflow-hidden" style={{ userSelect: 'none', pointerEvents: 'none' }}>
          <div className="flex items-center animate-marquee-rtl" style={{ width: 'max-content' }}>
            {[...BODY_CARDS, ...BODY_CARDS].map((card, i) => (
              <div key={i} className="flex items-center">
                <div style={{ width: '300px', flexShrink: 0, padding: '0 8px' }}>
                  <BodyCoveredCard {...card} />
                </div>
                <div className="flex-shrink-0 flex items-center justify-center" style={{ padding: '0 12px' }}>
                  <Image src="/arrow.svg" alt="→" width={59} height={30} unoptimized />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── SYMPTOMS ─────────────────────────────────────────────────── */}
      <section className="py-20 px-6 md:px-12" style={{ background: 'rgb(251, 241, 226)' }}>
        <div className="container mx-auto max-w-6xl">
          <div className="text-center mb-14">
            <h2 className="text-3xl md:text-5xl font-black mb-4" style={{ color: C.dark }}>
              The symptoms you blame on life<br />are deficiencies in disguise
            </h2>
            <p className="text-base" style={{ color: C.muted }}>Here&apos;s how your body is sending you signals.</p>
          </div>

          {/* 3 independent flex columns — each controls its own proportions */}
          <div className="flex gap-3" style={{ height: '528px' }}>

            {/* Col 1 — orange 40 % / dark 60 % */}
            <div className="flex flex-col gap-3 flex-1">
              <div style={{ flex: 2 }}><SymptomCard {...SYMPTOMS[0]} /></div>
              <div style={{ flex: 3 }}><SymptomCard {...SYMPTOMS[3]} /></div>
            </div>

            {/* Col 2 — dark 60 % / orange 40 % (inverted) */}
            <div className="flex flex-col gap-3 flex-1">
              <div style={{ flex: 3 }}><SymptomCard {...SYMPTOMS[1]} /></div>
              <div style={{ flex: 2 }}><SymptomCard {...SYMPTOMS[4]} /></div>
            </div>

            {/* Col 3 — orange 40 % / dark 60 % */}
            <div className="flex flex-col gap-3 flex-1">
              <div style={{ flex: 2 }}><SymptomCard {...SYMPTOMS[2]} /></div>
              <div style={{ flex: 3 }}><SymptomCard {...SYMPTOMS[5]} /></div>
            </div>

          </div>
        </div>
      </section>

      {/* ── WHY ROUTINES FAIL ────────────────────────────────────────── */}
      <section className="py-20 px-[10%]" style={{ background: '#FDFAF6' }}>
        <div className="container mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-4xl md:text-5xl font-black mb-4" style={{ color: '#111111' }}>Why Most Supplement Routines Fail</h2>
            <p className="text-base md:text-lg" style={{ color: '#6B6B6B' }}>It&apos;s not you. It&apos;s the system.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-14">
            {FAIL_CARDS.map((c) => (
              <FailCard key={c.title} {...c} />
            ))}
          </div>

          <div className="text-center">
            <p className="text-2xl md:text-3xl font-black mb-3" style={{ color: '#111111' }}>
              The system works because we evolve with your body.
            </p>
            <p className="text-base" style={{ color: '#6B6B6B' }}>
              Every month, new data updates your plan. Not a one-time fix. A living system.
            </p>
          </div>
        </div>
      </section>

      {/* ── HOW IT ACTUALLY WORKS ────────────────────────────────────── */}
      <section id="how-it-works" className="py-20 px-[10%]" style={{ background: '#FDFAF6' }}>
        <div className="container mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-4xl md:text-5xl font-black" style={{ color: '#111111' }}>How It Actually Works</h2>
          </div>

          <div className="flex flex-col gap-4">
            {/* Row 1: cards 1 & 2 */}
            <div className="flex gap-4">
              <div className="flex-1"><HowItWorksCard {...HOW_IT_WORKS[0]} /></div>
              <div className="flex-1"><HowItWorksCard {...HOW_IT_WORKS[1]} /></div>
            </div>
            {/* Row 2: cards 3 & 4 */}
            <div className="flex gap-4">
              <div className="flex-1"><HowItWorksCard {...HOW_IT_WORKS[2]} /></div>
              <div className="flex-1"><HowItWorksCard {...HOW_IT_WORKS[3]} /></div>
            </div>
            {/* Row 3: card 5 full width */}
            <div className="w-full"><HowItWorksCard {...HOW_IT_WORKS[4]} overlaySvg="/how-5-overlay.svg" /></div>
          </div>
        </div>
      </section>

      {/* ── EVERYTHING YOU GET + CLEAR PRICING ───────────────────────── */}
      <section className="py-20 px-[10%]" style={{ background: '#FDFAF6' }}>
        <div className="container mx-auto">

          {/* Everything You Get */}
          <h2 className="text-4xl md:text-5xl font-black text-center mb-12" style={{ color: '#111111' }}>Everything You Get</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-16 gap-y-6 mb-20">
            {EVERYTHING_YOU_GET.map((item) => (
              <div key={item} className="flex items-center gap-4">
                <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'rgb(237, 246, 240)' }}>
                  <Image src="/icon-tick.svg" alt="✓" width={16} height={16} unoptimized />
                </div>
                <p className="text-base" style={{ color: '#111111' }}>{item}</p>
              </div>
            ))}
          </div>

          {/* Clear Pricing */}
          <h2 className="text-4xl md:text-5xl font-black text-center mb-10" style={{ color: '#111111' }}>Clear Pricing</h2>

          <div className="flex justify-between items-stretch gap-6 mb-10">
            {/* Card 1 — 30-Day Kit */}
            <div className="rounded-2xl p-8 border-2" style={{ background: '#FFFFFF', borderColor: C.orange, width: '35vw' }}>
              <p className="text-sm mb-2" style={{ color: C.muted }}>Most popular</p>
              <p className="text-xl font-bold mb-4" style={{ color: '#111111' }}>30-Day Personalized Kit</p>
              <p className="text-4xl font-black mb-2" style={{ color: C.orange }}>₹1,500 — ₹3,500</p>
              <p className="text-sm mb-4" style={{ color: C.muted }}>₹3,500 / month · based on your needs</p>
              <p className="text-sm leading-relaxed" style={{ color: '#444' }}>Personalized based on your specific deficiencies and health goals. Evolves with you each month.</p>
            </div>

            {/* Card 2 — Blood Work */}
            <div className="rounded-2xl p-8 border-2" style={{ background: '#FFFFFF', borderColor: C.orange, width: '35vw' }}>
              <p className="text-sm mb-2" style={{ color: C.muted }}>Optional add-on</p>
              <p className="text-xl font-bold mb-4" style={{ color: '#111111' }}>Blood Work</p>
              <p className="text-4xl font-black mb-2" style={{ color: C.orange }}>₹999</p>
              <p className="text-sm mb-4" style={{ color: C.muted }}>— ₹1,499 · via Thyrocare partnership</p>
              <p className="text-sm leading-relaxed" style={{ color: '#444' }}>Complete diagnostic profile. Reveals your actual biological state — deficiencies that symptoms alone won&apos;t show.</p>
            </div>
          </div>

          {/* Bottom trust row */}
          <div className="flex flex-col sm:flex-row justify-center items-center gap-8">
            {['No hidden fees', 'No upsells', 'Cancel anytime'].map((label) => (
              <div key={label} className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'rgb(237, 246, 240)' }}>
                  <Image src="/icon-tick.svg" alt="✓" width={16} height={16} unoptimized />
                </div>
                <p className="text-base" style={{ color: '#111111' }}>{label}</p>
              </div>
            ))}
          </div>

        </div>
      </section>

      {/* ── TESTIMONIALS ─────────────────────────────────────────────── */}
      <section id="testimonials" className="py-20" style={{ background: 'rgb(251, 241, 226)' }}>
        <div className="text-center mb-12 px-6">
          <h2 className="text-4xl md:text-5xl font-black mb-3" style={{ color: '#111111' }}>People Like You Are Improving</h2>
          <p className="text-base" style={{ color: '#888' }}>Real results from real people</p>
        </div>

        {/* Marquee row */}
        <div className="w-full overflow-hidden" style={{ userSelect: 'none', pointerEvents: 'none' }}>
          <div className="flex animate-marquee-rtl" style={{ width: 'max-content', gap: '20px' }}>
            {[...TESTIMONIALS, ...TESTIMONIALS].map((t, i) => (
              <TestimonialCard key={i} {...t} />
            ))}
          </div>
        </div>
      </section>

      {/* ── BUILT ON RIGOROUS STANDARDS ──────────────────────────────── */}
      <section className="py-20 px-[10%]" style={{ background: '#FFFFFF' }}>
        <div className="container mx-auto">
          <div className="text-center mb-14">
            <h2 className="text-4xl md:text-5xl font-black mb-4" style={{ color: '#111111' }}>Built on Rigorous Standards</h2>
            <p className="text-base" style={{ color: '#888' }}>Science-backed. Clinically approved. Tested for safety.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {STANDARDS.map((s) => (
              <div key={s.label} className="flex flex-col items-center text-center p-8 rounded-3xl border" style={{ background: '#FFFFFF', borderColor: '#E5E0D8' }}>
                <Image src={s.iconSrc} alt={s.label} width={64} height={64} unoptimized className="mb-6" style={{ filter: 'brightness(0) saturate(100%) invert(39%) sepia(80%) saturate(900%) hue-rotate(346deg) brightness(98%)' }} />
                <p className="text-lg font-bold mb-3" style={{ color: '#111111' }}>{s.label}</p>
                <p className="text-sm leading-relaxed" style={{ color: '#888' }}>{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── WHY THE DIFFERENCE MATTERS ───────────────────────────────── */}
      <section className="py-20 px-[10%]" style={{ background: 'rgb(251, 241, 226)' }}>
        <div className="container mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-4xl md:text-5xl font-black mb-3" style={{ color: '#111111' }}>Why the difference matters</h2>
            <p className="text-base" style={{ color: '#888' }}>Uveraa vs. The Alternatives</p>
          </div>

          <div className="overflow-x-auto rounded-2xl overflow-hidden">
            <table className="w-full min-w-[700px] text-sm">
              <thead>
                <tr style={{ background: '#222220', color: '#FFFFFF' }}>
                  <th className="text-left px-6 py-5 font-semibold">Feature</th>
                  <th className="text-left px-6 py-5 font-semibold" style={{ color: '#F96332' }}>Uveraa</th>
                  <th className="text-left px-6 py-5 font-semibold">Generic Supplements</th>
                  <th className="text-left px-6 py-5 font-semibold">One-Time Doctor Plan</th>
                  <th className="text-left px-6 py-5 font-semibold">DIY Nutritionist</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row, i) => (
                  <tr key={row.feature} style={{ background: i % 2 === 0 ? '#FFFFFF' : 'rgb(250, 250, 250)' }}>
                    <td className="px-6 py-5 font-medium text-sm" style={{ color: '#111' }}>{row.feature}</td>
                    <td className="px-6 py-5 text-sm font-semibold" style={{ color: '#F96332' }}>{row.us}</td>
                    <td className="px-6 py-5 text-sm" style={{ color: '#444' }}>{row.col2}</td>
                    <td className="px-6 py-5 text-sm" style={{ color: '#444' }}>{row.col3}</td>
                    <td className="px-6 py-5 text-sm" style={{ color: '#444' }}>{row.col4}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────────── */}
      <section id="faq" className="py-20 px-6 md:px-12" style={{ background: C.cream2 }}>
        <div className="container mx-auto max-w-3xl">
          <div className="text-center mb-12">
            <SectionLabel>FAQ</SectionLabel>
            <h2 className="text-3xl md:text-4xl font-bold">Frequently Asked Questions</h2>
          </div>

          <div>
            {FAQS.map((item) => (
              <FaqRow key={item.q} item={item} />
            ))}
          </div>
        </div>
      </section>

      {/* ── BOTTOM CTA ───────────────────────────────────────────────── */}
      <section className="py-24 px-6 md:px-12 text-center relative overflow-hidden" style={{ background: C.orange }}>
        <div className="absolute inset-0 opacity-20" style={{ background: 'radial-gradient(ellipse at 30% 50%, #FF9966 0%, transparent 60%)' }} />
        <div className="relative z-10 max-w-xl mx-auto">
          <h2 className="text-3xl md:text-4xl font-black text-white mb-4">
            Ready to start your<br />personalization?
          </h2>
          <p className="text-white opacity-75 text-sm mb-8 leading-relaxed">
            Thousands of people are already optimising their health with Uveraa. Take the 2-min quiz. See your deficiencies. Free, by TD.
          </p>
          <button
            onClick={handleCta}
            className="px-8 py-4 rounded-full font-bold text-sm border-2 border-white text-white hover:bg-white hover:text-orange-500 transition-colors"
          >
            Begin Your Personalization
          </button>
        </div>
      </section>

      {/* ── FOOTER ───────────────────────────────────────────────────── */}
      <footer className="px-6 md:px-12 py-16" style={{ background: C.dark }}>
        <div className="container mx-auto max-w-6xl">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-10 mb-12">
            <div>
              <Image src="/uveraa-logo.png" alt="uveraa" width={90} height={28} className="object-contain mb-4 brightness-200" />
              <p className="text-xs leading-relaxed" style={{ color: '#666' }}>
                Personalised supplement packs built from your biology.
              </p>
              <div className="flex gap-3 mt-5">
                {['f', 'in', 'tw', 'ig'].map((s) => (
                  <span key={s} className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold cursor-pointer hover:opacity-80" style={{ background: '#222', color: '#888' }}>
                    {s}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider mb-4" style={{ color: '#555' }}>Company</p>
              {['About', 'Blog', 'Careers', 'Contact Us', 'Press'].map((l) => (
                <p key={l} className="text-xs mb-2.5 cursor-pointer hover:opacity-80" style={{ color: '#666' }}>{l}</p>
              ))}
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider mb-4" style={{ color: '#555' }}>Support</p>
              {['FAQ', 'Privacy Policy', 'Terms of Service', 'Refund Policy', 'Shipping Info'].map((l) => (
                <p key={l} className="text-xs mb-2.5 cursor-pointer hover:opacity-80" style={{ color: '#666' }}>{l}</p>
              ))}
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider mb-4" style={{ color: '#555' }}>Stay up to date</p>
              <p className="text-xs mb-4 leading-relaxed" style={{ color: '#666' }}>Get health tips and personalisation updates.</p>
              <div className="flex gap-2">
                <input
                  type="email"
                  placeholder="your@email.com"
                  className="flex-1 bg-[#1A1A1A] border border-[#2A2A2A] rounded-lg px-3 py-2 text-xs text-white placeholder-[#555] outline-none focus:border-orange-500 transition-colors"
                />
                <button className="px-3 py-2 rounded-lg text-white text-xs font-semibold" style={{ background: C.orange }}>
                  →
                </button>
              </div>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3" style={{ borderTop: '1px solid #1E1E1E' }}>
            <p className="text-[11px]" style={{ color: '#444' }}>© 2025 Uveraa. All rights reserved.</p>
            <p className="text-[11px]" style={{ color: '#444' }}>Made with care for your biology.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

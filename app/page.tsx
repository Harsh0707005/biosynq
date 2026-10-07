'use client';

import { useState, useEffect, useRef, type CSSProperties } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Facebook } from 'lucide-react';
import { SOCIAL_LINKS } from '@/lib/social';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { ipdStateAllowsDashboard } from '@/lib/ipd/dashboardAccess';
import { resolveJourneyPath } from '@/lib/journey/resolveJourneyPath';
import { useDashboardAccess } from '@/lib/hooks/useDashboardAccess';
import LoginModal from '@/components/LoginModal';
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
  Menu,
  X,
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

/* Hero background slideshow (pre-optimised webp — see public/opt) */
const HERO_IMAGES = [
  '/opt/hero-packets.webp',
  '/opt/hero-bg-1.webp',
  '/opt/hero-bg-2.webp',
  '/opt/hero-bg-3.webp',
];

/* ─── Small reusable components ─────────────────────────────────── */
function NavLink({ href, children, onClick }: { href: string; children: React.ReactNode; onClick?: () => void }) {
  return (
    <Link href={href} onClick={onClick} className="text-sm font-medium hover:opacity-70 transition-opacity" style={{ color: C.dark }}>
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
  hoverStyle,
}: {
  title: string;
  badge: string;
  desc: string;
  orange?: boolean;
  hoverStyle?: CSSProperties;
}) {
  const [hovered, setHovered] = useState(false);
  const bg = orange ? '#F04D23' : '#222220';
  return (
    <div
      className="p-5 md:p-7 flex flex-row h-full gap-4 md:gap-5 cursor-pointer"
      style={{
        background: bg,
        borderTopLeftRadius: '24px',
        borderTopRightRadius: '24px',
        borderBottomLeftRadius: '24px',
        borderBottomRightRadius: '24px',
        transition: 'border-radius 0.3s ease',
        ...(hovered && hoverStyle ? hoverStyle : {}),
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Left — text content */}
      <div className="flex flex-col flex-1 min-w-0">
        <p className="text-2xl sm:text-3xl md:text-4xl font-black leading-tight text-white mb-4 md:mb-5">{title}</p>
        <p className="text-base font-bold mb-3 text-white">{badge}</p>
        <p className="text-base leading-relaxed text-white opacity-80">{desc}</p>
      </div>
      {/* Right — arrow circle */}
      <div className="flex-shrink-0 flex items-start pt-1">
        <div className="w-12 h-12 rounded-full flex items-center justify-center" style={{ background: 'rgb(251, 241, 226)' }}>
          <Image
            src="/arrow-down.svg"
            alt="↓"
            width={14}
            height={22}
            unoptimized
            style={{
              transform: hovered ? 'rotate(30deg)' : 'rotate(0deg)',
              transition: 'transform 0.3s ease',
            }}
          />
        </div>
      </div>
    </div>
  );
}

function FailCard({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="p-6 md:p-8 rounded-3xl border h-full" style={{ background: '#FDFAF6', borderColor: '#E0DADA' }}>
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
  narrowText,
  leftPad,
}: {
  num: string;
  title: string;
  desc: string;
  bgSvg: string;
  overlaySvg?: string;
  narrowText?: boolean;
  leftPad?: string;
}) {
  return (
    <div className="relative rounded-2xl overflow-hidden min-h-[200px] md:min-h-[220px]">
      {/* Background image */}
      <Image
        src={bgSvg}
        alt={title}
        fill
        sizes="(max-width: 768px) 100vw, 50vw"
        className={overlaySvg ? 'object-cover' : 'object-cover md:object-contain'}
      />

      {/* Mobile scrim — text sits over the photo on narrow screens */}
      {!overlaySvg && (
        <div className="md:hidden absolute inset-0 z-[1]" style={{ background: 'linear-gradient(to right, rgba(20,20,20,0.25) 0%, rgba(20,20,20,0.62) 30%, rgba(20,20,20,0.68) 100%)' }} />
      )}

      {/* Overlay for card 5 */}
      {overlaySvg && (
        <>
          <div className="absolute inset-0" style={{ background: 'rgba(30,30,30,0.72)', zIndex: 1 }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={overlaySvg} alt="" style={{ position: 'absolute', bottom: '-20%', left: '15%', width: '50%', height: '80%', objectFit: 'contain', objectPosition: 'bottom left', zIndex: 2 }} />
        </>
      )}

      {/* Text — flows on mobile so the card grows with it, overlaid on md+ */}
      <div
        className="relative md:absolute md:inset-0 flex flex-col justify-center z-10 overflow-hidden min-h-[200px] md:min-h-0 pl-[34%] pr-5 py-6 md:py-0 md:pl-[var(--pad-l)] md:pr-[var(--pad-r)]"
        style={{ '--pad-l': leftPad ?? '38%', '--pad-r': narrowText ? '15%' : '5%' } as CSSProperties}
      >
        <p className="text-lg md:text-2xl font-black text-white mb-2 md:mb-3 leading-tight">{title}</p>
        <p className="text-sm md:text-base leading-relaxed" style={{ color: 'rgba(255,255,255,0.82)' }}>{desc}</p>
      </div>
    </div>
  );
}

function TestimonialCard({
  name,
  location,
  text,
  stars,
}: {
  name: string;
  location: string;
  text: string;
  stars: number;
}) {
  return (
    <div className="rounded-2xl p-6 flex flex-col shrink-0" style={{ background: '#FFFFFF', border: '1.5px solid #FF4800', width: 'min(420px, 82vw)', minHeight: '260px' }}>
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
      <div>
        <p className="text-sm font-bold" style={{ color: '#111' }}>{name}</p>
        <p className="text-xs" style={{ color: '#888' }}>{location}</p>
      </div>
    </div>
  );
}


/* Compact trust badges — mobile only, reuses the "Built on Rigorous Standards" icons */
function TrustBadges({ variant, className = '' }: { variant: 'onOrange' | 'onCream'; className?: string }) {
  const onOrange = variant === 'onOrange';
  return (
    <div className={`md:hidden flex flex-nowrap items-stretch justify-center gap-2 ${className}`}>
      {TRUST_BADGES.map((b) => (
        <div
          key={b.label}
          className="flex flex-col items-center justify-start text-center gap-1.5 px-2 py-2.5 rounded-xl flex-1 min-w-0"
          style={
            onOrange
              ? { background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.28)' }
              : { background: '#FFFFFF', border: `1px solid ${C.border}` }
          }
        >
          <Image
            src={b.iconSrc}
            alt={b.label}
            width={22}
            height={22}
            unoptimized
            style={{
              filter: onOrange
                ? 'brightness(0) invert(1)'
                : 'brightness(0) saturate(100%) invert(39%) sepia(80%) saturate(900%) hue-rotate(346deg) brightness(98%)',
            }}
          />
          <span
            className="text-[10px] font-semibold leading-tight"
            style={{ color: onOrange ? '#FFFFFF' : '#111111' }}
          >
            {b.label}
          </span>
        </div>
      ))}
    </div>
  );
}

function FaqRow({ item }: { item: FaqItem }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b py-4 cursor-pointer" style={{ borderColor: C.border }} onClick={() => setOpen(!open)}>
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm font-medium" style={{ color: C.text }}>{item.q}</p>
        <span className="text-xl font-light flex-shrink-0" style={{ color: C.muted }}>{open ? '−' : '+'}</span>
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
    hoverStyle: { borderBottomRightRadius: '56px' },
  },
  {
    title: "Can't Sleep / Brain Fog",
    badge: 'Magnesium Gap',
    desc: "You think: I'm too stressed. Your body says: I need magnesium for neurotransmitter regulation and sleep-wake cycles.",
    orange: false,
    hoverStyle: { borderTopLeftRadius: '56px', borderTopRightRadius: '56px' },
  },
  {
    title: 'Weight Resistance',
    badge: 'Nutrient Malabsorption',
    desc: 'You think: My metabolism is broken. Your body says: Fix digestion and absorption first.',
    orange: true,
    hoverStyle: { borderTopRightRadius: '56px' },
  },
  {
    title: 'Hair Loss / Dull Skin',
    badge: 'Zinc / Collagen Deficit',
    desc: "You think: Bad genetics. Your body says: I'm missing the building blocks for hair growth and skin regeneration.",
    orange: false,
    hoverStyle: { borderBottomLeftRadius: '56px' },
  },
  {
    title: 'Irregular Cycles',
    badge: 'Iodine / Selenium Gap',
    desc: "You think: This is normal for me. Your body says: My thyroid and endocrine system need specific trace minerals.",
    orange: true,
    hoverStyle: { borderBottomLeftRadius: '56px', borderBottomRightRadius: '56px' },
  },
  {
    title: 'Anxiety & Mood Swings',
    badge: 'Vitamin D / Omega-3',
    desc: "You think: I need therapy. Your body says: I'm missing key nutrients that regulate serotonin and dopamine.",
    orange: false,
    hoverStyle: { borderTopLeftRadius: '56px', borderBottomRightRadius: '56px' },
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
  { num: '01', title: 'Understand You',    desc: "Blood work + lifestyle assessment reveals your complete picture. We see what most doctors miss: your biology + your daily reality.", bgSvg: '/opt/how-1.webp' },
  { num: '02', title: 'Build Your Stack',  desc: "30 pre-measured sachets. One per day. Everything your body needs, nothing it doesn't. No bottles. No guessing.", bgSvg: '/opt/how-2.webp' },
  { num: '03', title: 'Doctors Review',    desc: "Clinically validated protocols ensuring safety and efficacy. Every formula is reviewed by medical professionals.", bgSvg: '/opt/how-3.webp' },
  { num: '04', title: 'Track & Support',   desc: "Monthly check-ins, expert guidance, progress tracking on your dashboard. You're never alone in this.", bgSvg: '/opt/how-4.webp' },
  { num: '05', title: 'Improve With Data', desc: "Day 30 body score + Day 60 refinement. Your plan evolves every month based on what actually works for you.", bgSvg: '/opt/how-5.webp' },
];

const EVERYTHING_YOU_GET = [
  '30-day personalized supplement kit (daily pre-measured sachets)',
  'Body Score tracking across 6 health dimensions',
  'Expert guidance via WhatsApp + dashboard support',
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
  },
  {
    name: 'Nisha S., 28',
    location: 'Mumbai | Nutritionist',
    text: '"First time I\'ve seen my actual deficiencies in writing with clinical backing. Makes sense now. The sachet format made me actually consistent for once."',
    stars: 5,
  },
  {
    name: 'Dr. Priya K.',
    location: 'Bangalore | General Physician',
    text: '"I don\'t usually have much to say about supplements. This is the exception — the plan is built off actual blood work, a doctor signs off on it, and it gets refined every month instead of staying static."',
    stars: 5,
  },
  {
    name: 'Vikram J., 35',
    location: 'Bangalore | Fitness Coach',
    text: '"I actually take these. The sachet format is genius. No bottles, no confusion. Just take it and move on. Three months in and I haven\'t missed a day."',
    stars: 5,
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

/* Subset of STANDARDS surfaced as trust badges on mobile */
const TRUST_BADGES = STANDARDS.filter((s) =>
  ['GMP Certified', 'Science-Based', 'FSSAI Approved'].includes(s.label)
);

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


/* ─── Main Component ─────────────────────────────────────────────── */
export default function Home() {
  const { user } = useAuth();
  const canOpenDashboard = useDashboardAccess();
  const router = useRouter();
  const [ctaLabel, setCtaLabel] = useState('Build your personalized Supplement kit');
  const scrollRef = useRef<HTMLDivElement>(null);
  const failScrollRef = useRef<HTMLDivElement>(null);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [mounted, setMounted] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [loginRedirectPath, setLoginRedirectPath] = useState<string | undefined>(undefined);
  const [heroSlide, setHeroSlide] = useState(0);
  const [heroReady, setHeroReady] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  /* Mount the remaining slides (and start rotating) only once the browser is
     idle, so the first frame owns the network during initial paint */
  useEffect(() => {
    const start = () => setHeroReady(true);
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    const id = w.requestIdleCallback ? w.requestIdleCallback(start) : window.setTimeout(start, 600);
    return () => { if (!w.requestIdleCallback) clearTimeout(id); };
  }, []);

  useEffect(() => {
    if (!heroReady) return;
    const id = setInterval(() => {
      setHeroSlide((prev) => (prev + 1) % HERO_IMAGES.length);
    }, 1000);
    return () => clearInterval(id);
  }, [heroReady]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  /* Scroll-reveal: observe all [data-reveal] elements */
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>('[data-reveal]');
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).classList.add('reveal-visible');
            (entry.target as HTMLElement).classList.remove('reveal-hidden');
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.07 }
    );
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    fetch('/api/faqs')
      .then(r => r.json())
      .then(data => {
        const items = (data.faqs || []) as Array<{ question: string; answer: string }>;
        setFaqs(items.map(f => ({ q: f.question, a: f.answer })));
      })
      .catch(() => {});
  }, []);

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
      if (dashRes.ok) return resolveJourneyPath(await dashRes.json());
    } catch {}

    return { path: '/start', label: 'Build your personalized Supplement kit' };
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

  /* auto-scroll "why routines fail" carousel (mobile) — pauses while the user swipes */
  useEffect(() => {
    const el = failScrollRef.current;
    if (!el) return;
    let frame: number;
    let pausedUntil = 0;
    // browsers round scrollLeft, so track the position as a float ourselves
    let pos = el.scrollLeft;
    const pause = () => { pausedUntil = Date.now() + 2500; pos = el.scrollLeft; };
    const tick = () => {
      const half = el.scrollWidth / 2;
      // half === 0 while the carousel is display:none (sm+ breakpoints)
      if (half > 0 && Date.now() >= pausedUntil) {
        pos += 0.4;
        // list is duplicated — wrap back once the first copy has passed
        if (pos >= half) pos -= half;
        el.scrollLeft = pos;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    el.addEventListener('touchstart', pause, { passive: true });
    el.addEventListener('touchmove', pause, { passive: true });
    el.addEventListener('wheel', pause, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('touchstart', pause);
      el.removeEventListener('touchmove', pause);
      el.removeEventListener('wheel', pause);
    };
  }, []);

  return (
    <div
      className={mounted ? 'animate-page-in' : 'opacity-0'}
      style={{ background: C.cream, color: C.text, fontFamily: "'Host Grotesk', sans-serif" }}
    >

      <LoginModal
        isOpen={isLoginOpen}
        onClose={() => setIsLoginOpen(false)}
        redirectPath={loginRedirectPath}
      />

      {/* ── NAV ─────────────────────────────────────────────────────── */}
      <nav
        className="fixed top-[var(--dev-banner-h)] left-0 right-0 z-50 transition-all duration-300"
        style={{
          background: scrolled ? 'rgba(250,247,242,0.95)' : 'transparent',
          backdropFilter: scrolled ? 'blur(12px)' : 'none',
          borderBottom: scrolled ? `1px solid ${C.border}` : '1px solid transparent',
        }}
      >
        {/* Main nav row */}
        <div className="flex items-center justify-between px-6 md:px-12 h-16">
          <Link href="/" className="flex items-center gap-2">
            <Image src="/uveraa-logo.png" alt="uveraa" width={56} height={56} className="object-contain w-10 h-10 md:w-14 md:h-14" />
            <span className="font-bold" style={{ color: C.dark, fontSize: 'clamp(2rem, 8vw, 2.88rem)', lineHeight: '1', marginTop: '-4px' }}>uveraa</span>
          </Link>

          {/* Desktop links */}
          <div className="hidden md:flex items-center gap-8">
            <NavLink href="#focus">Focus Areas</NavLink>
            <NavLink href="#how-it-works">How It Works</NavLink>
            <NavLink href="#testimonials">Testimonials</NavLink>
            <NavLink href="#faq">FAQ</NavLink>
          </div>

          {/* Right side: Login + Get Started + hamburger */}
          <div className="flex items-center gap-3">
            {!user ? (
              <button
                onClick={() => { setLoginRedirectPath(undefined); setIsLoginOpen(true); }}
                className="hidden md:block text-sm font-semibold px-5 py-2 rounded-full border transition-colors"
                style={{ color: C.dark, borderColor: C.border }}
              >
                Login
              </button>
            ) : canOpenDashboard ? (
              <Link
                href="/dashboard"
                className="hidden md:block text-sm font-semibold px-5 py-2 rounded-full border transition-colors"
                style={{ color: C.dark, borderColor: C.border }}
              >
                Dashboard
              </Link>
            ) : null}
            <button
              onClick={handleCta}
              className="hidden md:block text-sm font-semibold px-5 py-2 rounded-full text-white transition-colors"
              style={{ background: C.orange }}
            >
              Get Started
            </button>
            {/* Hamburger — mobile only */}
            <button
              className="md:hidden flex items-center justify-center w-9 h-9 rounded-full transition-colors"
              style={{ color: C.dark }}
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {/* Mobile dropdown menu */}
        {mobileMenuOpen && (
          <div
            className="md:hidden px-6 pb-5 pt-2 flex flex-col gap-4 border-t"
            style={{ background: '#FFFFFF', borderColor: C.border }}
          >
            <NavLink href="#focus" onClick={() => setMobileMenuOpen(false)}>Focus Areas</NavLink>
            <NavLink href="#how-it-works" onClick={() => setMobileMenuOpen(false)}>How It Works</NavLink>
            <NavLink href="#testimonials" onClick={() => setMobileMenuOpen(false)}>Testimonials</NavLink>
            <NavLink href="#faq" onClick={() => setMobileMenuOpen(false)}>FAQ</NavLink>
            {!user ? (
              <button
                onClick={() => { setMobileMenuOpen(false); setLoginRedirectPath(undefined); setIsLoginOpen(true); }}
                className="text-sm font-semibold text-left"
                style={{ color: C.dark }}
              >
                Login
              </button>
            ) : canOpenDashboard ? (
              <NavLink href="/dashboard" onClick={() => setMobileMenuOpen(false)}>Dashboard</NavLink>
            ) : null}
            <button
              onClick={() => { setMobileMenuOpen(false); handleCta(); }}
              className="text-sm font-semibold px-5 py-2.5 rounded-full text-white transition-colors"
              style={{ background: C.orange }}
            >
              Get Started
            </button>
          </div>
        )}
      </nav>

      {/* ── HERO ─────────────────────────────────────────────────────── */}
      <section
        className="pt-16 min-h-[78vh] md:min-h-screen flex items-center relative overflow-hidden"
        style={{ background: C.orange }}
      >
        {/* Full-bleed background slideshow — only the first frame is fetched
            eagerly; the rest mount once the page is interactive so they don't
            compete with LCP */}
        {HERO_IMAGES.map((src, i) => (
          (i === 0 || heroReady) && (
            <Image
              key={src}
              src={src}
              alt=""
              fill
              priority={i === 0}
              loading={i === 0 ? 'eager' : 'lazy'}
              className="object-cover object-right"
              sizes="100vw"
              style={{
                opacity: heroSlide === i ? 1 : 0,
                transition: 'opacity 0.6s ease-in-out',
              }}
            />
          )
        ))}
        {/* Left-side fade so text stays legible (desktop) */}
        <div className="hidden md:block absolute inset-0" style={{ background: 'linear-gradient(to right, rgba(249,99,50,0.92) 0%, rgba(249,99,50,0.80) 45%, rgba(249,99,50,0.10) 75%, transparent 100%)' }} />
        {/* Mobile: heavier wash — text sits on top of the image, not beside it */}
        <div className="md:hidden absolute inset-0" style={{ background: 'linear-gradient(to bottom, rgba(249,99,50,0.86) 0%, rgba(249,99,50,0.80) 55%, rgba(249,99,50,0.92) 100%)' }} />

        <div className="container mx-auto px-6 md:px-12 py-10 md:py-28 relative z-10">
          {/* Left — text: no left margin on mobile, ml-[5%] on md+ */}
          <div className="max-w-lg text-white md:ml-[5%]">
            <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-black leading-tight mb-6">
              Stop Guessing<br />Supplements..
            </h1>
            <p className="text-sm sm:text-base md:text-lg max-w-md mb-8 leading-relaxed" style={{ color: C.white }}>
              Personalized supplements kit built from your bloodwork &amp; lifestyle. Backed by Science &amp; In-house Clinical Team.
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

            {/* Trust badges — mobile only */}
            <TrustBadges variant="onOrange" className="mt-8" />
          </div>
        </div>
      </section>

      {/* ── YOUR ENTIRE BODY COVERED ─────────────────────────────────── */}
      <section data-reveal  id="focus" className="reveal-hidden py-12 md:py-20" style={{ background: '#FAF7F2' }}>
        {/* Heading — constrained */}
        <div className="text-center mb-8 md:mb-14 px-6 md:px-12">
          <h2 className="text-3xl md:text-5xl font-bold mb-5" style={{ color: C.dark }}>Your entire body — covered</h2>
          <p className="text-base md:text-lg max-w-2xl mx-auto leading-relaxed" style={{ color: C.muted }}>
            We solve real problems all at once — because your body is one integrated system. With a scientific, informed approach backed by blood work and clinical expertise.
          </p>

          {/* Trust badges — mobile only */}
          <TrustBadges variant="onCream" className="mt-6" />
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
      <section data-reveal  className="reveal-hidden py-12 md:py-20 px-6 md:px-12" style={{ background: 'rgb(251, 241, 226)' }}>
        <div className="container mx-auto max-w-6xl">
          <div className="text-center mb-8 md:mb-14">
            <h2 className="text-3xl md:text-5xl font-black mb-4" style={{ color: C.dark }}>
              The symptoms you blame on life<br />are deficiencies in disguise
            </h2>
            <p className="text-base" style={{ color: C.muted }}>Here&apos;s how your body is sending you signals.</p>
          </div>

          <div className="flex flex-col gap-3 lg:flex-row">

            {/* Col 1 — orange 40% / dark 60% */}
            <div className="flex flex-col gap-3 lg:flex-1">
              <div className="lg:flex-[2]"><SymptomCard {...SYMPTOMS[0]} /></div>
              <div className="lg:flex-[3]"><SymptomCard {...SYMPTOMS[3]} /></div>
            </div>

            {/* Col 2 — dark 60% / orange 40% (inverted) */}
            <div className="flex flex-col gap-3 lg:flex-1">
              <div className="lg:flex-[3]"><SymptomCard {...SYMPTOMS[1]} /></div>
              <div className="lg:flex-[2]"><SymptomCard {...SYMPTOMS[4]} /></div>
            </div>

            {/* Col 3 — orange 40% / dark 60% */}
            <div className="flex flex-col gap-3 lg:flex-1">
              <div className="lg:flex-[2]"><SymptomCard {...SYMPTOMS[2]} /></div>
              <div className="lg:flex-[3]"><SymptomCard {...SYMPTOMS[5]} /></div>
            </div>

          </div>
        </div>
      </section>

      {/* ── WHY ROUTINES FAIL ────────────────────────────────────────── */}
      <section data-reveal  className="reveal-hidden py-12 md:py-20 px-6 md:px-[10%]" style={{ background: '#FDFAF6' }}>
        <div className="container mx-auto">
          <div className="text-center mb-8 md:mb-12">
            <h2 className="text-3xl md:text-4xl lg:text-5xl font-black mb-4" style={{ color: '#111111' }}>Why Most Supplement Routines Fail</h2>
            <p className="text-base md:text-lg" style={{ color: '#6B6B6B' }}>It&apos;s not you. It&apos;s the system.</p>
          </div>

          {/* Mobile — auto-scrolling horizontal carousel (also swipeable) */}
          <div
            ref={failScrollRef}
            className="sm:hidden flex items-stretch gap-4 overflow-x-auto no-scrollbar mb-10 -mx-6 px-6"
            style={{ scrollbarWidth: 'none' }}
          >
            {[...FAIL_CARDS, ...FAIL_CARDS].map((c, i) => (
              <div key={`${c.title}-${i}`} className="shrink-0 w-[78vw] flex">
                <FailCard {...c} />
              </div>
            ))}
          </div>

          {/* Tablet / desktop — grid */}
          <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-14">
            {FAIL_CARDS.map((c) => (
              <FailCard key={c.title} {...c} />
            ))}
          </div>

          <div className="text-center">
            <p className="text-xl md:text-2xl lg:text-3xl font-black mb-3" style={{ color: '#111111' }}>
              The system works because we evolve with your body.
            </p>
            <p className="text-base mb-8" style={{ color: '#6B6B6B' }}>
              Every month, new data updates your plan. Not a one-time fix. A living system.
            </p>
            <button
              onClick={handleCta}
              className="px-7 py-3.5 rounded-full font-bold text-base md:text-lg text-white transition-colors"
              style={{ background: C.orange }}
            >
              Build Your Supplement Package
            </button>
          </div>
        </div>
      </section>

      {/* ── HOW IT ACTUALLY WORKS ────────────────────────────────────── */}
      <section data-reveal  id="how-it-works" className="reveal-hidden py-12 md:py-20 px-6 md:px-[10%]" style={{ background: '#FDFAF6' }}>
        <div className="container mx-auto">
          <div className="text-center mb-8 md:mb-12">
            <h2 className="text-3xl md:text-4xl lg:text-5xl font-black" style={{ color: '#111111' }}>How It Actually Works</h2>
          </div>

          <div className="flex flex-col gap-4">
            {/* Row 1: cards 1 & 2 — stacked on mobile, side-by-side on md+ */}
            <div className="flex flex-col md:flex-row gap-4">
              <div className="flex-1"><HowItWorksCard {...HOW_IT_WORKS[0]} /></div>
              <div className="flex-1"><HowItWorksCard {...HOW_IT_WORKS[1]} /></div>
            </div>
            {/* Row 2: cards 3 & 4 — stacked on mobile, side-by-side on md+ */}
            <div className="flex flex-col md:flex-row gap-4">
              <div className="flex-1"><HowItWorksCard {...HOW_IT_WORKS[2]} /></div>
              <div className="flex-1"><HowItWorksCard {...HOW_IT_WORKS[3]} /></div>
            </div>
            {/* Row 3: card 5 full width */}
            <div className="w-full"><HowItWorksCard {...HOW_IT_WORKS[4]} overlaySvg="/how-5-overlay.svg" narrowText leftPad="40%" /></div>
          </div>
        </div>
      </section>

      {/* ── EVERYTHING YOU GET + CLEAR PRICING ───────────────────────── */}
      <section data-reveal  className="reveal-hidden py-12 md:py-20 px-6 md:px-[10%]" style={{ background: '#FDFAF6' }}>
        <div className="container mx-auto">

          {/* Everything You Get */}
          <h2 className="text-3xl md:text-4xl lg:text-5xl font-black text-center mb-12" style={{ color: '#111111' }}>Everything You Get</h2>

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
          <h2 className="text-3xl md:text-4xl lg:text-5xl font-black text-center mb-10" style={{ color: '#111111' }}>Clear Pricing</h2>

          {/* Pricing cards: stacked on mobile, side-by-side on md+ */}
          <div className="flex flex-col md:flex-row justify-between items-stretch gap-6 mb-10">
            {/* Card 1 — 30-Day Kit */}
            <div className="rounded-2xl p-6 md:p-8 border-2 w-full md:w-[35vw]" style={{ background: '#FFFFFF', borderColor: C.orange }}>
              <p className="text-sm mb-2" style={{ color: C.muted }}>Most popular</p>
              <p className="text-xl font-bold mb-4" style={{ color: '#111111' }}>30-Day Personalized Kit</p>
              <p className="text-3xl md:text-4xl font-black mb-2" style={{ color: C.orange }}>₹1,500 — ₹3,500</p>
              <p className="text-sm mb-4" style={{ color: C.muted }}>₹3,500 / month · based on your needs</p>
              <p className="text-sm leading-relaxed" style={{ color: '#444' }}>Personalized based on your specific deficiencies and health goals. Evolves with you each month.</p>
            </div>

            {/* Card 2 — Blood Work */}
            <div className="rounded-2xl p-6 md:p-8 border-2 w-full md:w-[35vw]" style={{ background: '#FFFFFF', borderColor: C.orange }}>
              <p className="text-sm mb-2" style={{ color: C.muted }}>Optional add-on</p>
              <p className="text-xl font-bold mb-4" style={{ color: '#111111' }}>Blood Work</p>
              <p className="text-3xl md:text-4xl font-black mb-2" style={{ color: C.orange }}>₹999</p>
              <p className="text-sm mb-4" style={{ color: C.muted }}>— ₹1,499 · via Thyrocare partnership</p>
              <p className="text-sm leading-relaxed" style={{ color: '#444' }}>Complete diagnostic profile. Reveals your actual biological state — deficiencies that symptoms alone won&apos;t show.</p>
            </div>
          </div>

          {/* Bottom trust row */}
          <div className="flex flex-row flex-nowrap justify-center items-center gap-x-2 sm:gap-8">
            {['No hidden fees', 'No upsells', 'Cancel anytime'].map((label) => (
              <div key={label} className="flex items-center gap-1 sm:gap-3">
                <div className="w-4 h-4 sm:w-8 sm:h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'rgb(237, 246, 240)' }}>
                  <Image src="/icon-tick.svg" alt="✓" width={16} height={16} unoptimized className="w-2 h-2 sm:w-4 sm:h-4" />
                </div>
                <p className="text-[10px] sm:text-base whitespace-nowrap" style={{ color: '#111111' }}>{label}</p>
              </div>
            ))}
          </div>

        </div>
      </section>

      {/* ── TESTIMONIALS ─────────────────────────────────────────────── */}
      <section data-reveal  id="testimonials" className="reveal-hidden py-12 md:py-20" style={{ background: 'rgb(251, 241, 226)' }}>
        <div className="text-center mb-8 md:mb-12 px-6 md:px-12">
          <h2 className="text-3xl md:text-4xl lg:text-5xl font-black mb-3" style={{ color: '#111111' }}>People Like You Are Improving</h2>
          <p className="text-base" style={{ color: '#888' }}>Real results from real people</p>
        </div>

        {/* Marquee row */}
        <div className="w-full overflow-hidden px-4 md:px-0" style={{ userSelect: 'none', pointerEvents: 'none' }}>
          <div className="flex animate-marquee-rtl" style={{ width: 'max-content', gap: '20px' }}>
            {[...TESTIMONIALS, ...TESTIMONIALS].map((t, i) => (
              <TestimonialCard key={i} {...t} />
            ))}
          </div>
        </div>
      </section>

      {/* ── BUILT ON RIGOROUS STANDARDS ──────────────────────────────── */}
      <section data-reveal  className="reveal-hidden py-12 md:py-20 px-6 md:px-[10%]" style={{ background: '#FFFFFF' }}>
        <div className="container mx-auto">
          <div className="text-center mb-8 md:mb-14">
            <h2 className="text-3xl md:text-4xl lg:text-5xl font-black mb-4" style={{ color: '#111111' }}>Built on Rigorous Standards</h2>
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
      <section data-reveal  className="reveal-hidden py-12 md:py-20 px-6 md:px-[10%]" style={{ background: 'rgb(251, 241, 226)' }}>
        <div className="container mx-auto">
          <div className="text-center mb-8 md:mb-12">
            <h2 className="text-3xl md:text-4xl lg:text-5xl font-black mb-3" style={{ color: '#111111' }}>Why the difference matters</h2>
            <p className="text-base" style={{ color: '#888' }}>Uveraa vs. The Alternatives</p>
          </div>

          {/* overflow-x-auto ensures the table scrolls horizontally on mobile */}
          <div className="overflow-x-auto rounded-2xl">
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
      <section data-reveal  id="faq" className="reveal-hidden py-12 md:py-20 px-6 md:px-12" style={{ background: '#FFFFFF' }}>
        <div className="mx-auto w-full max-w-2xl">
          <div className="text-center mb-8 md:mb-12">
            <h2 className="text-3xl md:text-4xl font-bold">Frequently Asked Questions</h2>
          </div>

          <div>
            {faqs.length === 0 ? (
              <p className="text-sm text-center py-8" style={{ color: C.muted }}>No FAQs available yet.</p>
            ) : (
              faqs.map((item) => <FaqRow key={item.q} item={item} />)
            )}
          </div>
        </div>
      </section>

      {/* ── BOTTOM CTA ───────────────────────────────────────────────── */}
      <section data-reveal
        className="reveal-hidden relative overflow-hidden py-14 md:py-20 px-6 md:px-24"
        style={{ background: 'rgb(36, 36, 36)' }}
      >
        {/* Union circles — hidden on mobile, visible on md+ */}
        <div className="hidden md:block absolute right-0 top-0 h-full pointer-events-none select-none" style={{ width: '19%' }}>
          <Image
            src="/cta-circles.svg"
            alt=""
            fill={false}
            width={300}
            height={260}
            unoptimized
            className="object-contain object-right"
            style={{ position: 'absolute', right: '-8%', top: '50%', transform: 'translateY(-50%)', width: '100%', height: 'auto' }}
          />
        </div>

        {/* Content: centered on mobile, left-aligned on md+ */}
        <div className="relative z-10 max-w-xl mx-auto md:mx-0 text-center md:text-left">
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-black text-white leading-tight mb-6">
            Ready to start your<br />personalization?
          </h2>
          <p className="text-base mb-10 leading-relaxed" style={{ color: 'rgba(255,255,255,0.6)' }}>
            7-minute assessment. Personalized plan. Real results by Day 30.<br />
            No guessing. No generic supplements.
          </p>
          <button
            onClick={handleCta}
            className="px-8 py-4 rounded-full font-semibold text-white text-base transition-opacity hover:opacity-90"
            style={{ background: C.orange, fontFamily: 'monospace' }}
          >
            Begin Your Analysis Today →
          </button>
        </div>
      </section>

      {/* ── FOOTER ───────────────────────────────────────────────────── */}
      <footer className="px-6 md:px-16 py-12 md:py-16" style={{ background: 'rgb(18, 18, 18)' }}>
        <div className="container mx-auto max-w-6xl">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-10 mb-12">

            {/* Brand */}
            <div>
              <div className="flex items-center gap-2 mb-2">
                <Image src="/uveraa-logo.png" alt="uveraa" width={32} height={32} className="object-contain" />
                <span className="text-xl font-bold text-white">uveraa</span>
              </div>
              <p className="text-xs mb-6" style={{ color: 'rgba(255,255,255,0.45)' }}>All rights reserved</p>
              {/* Social icons: wrap to prevent overflow */}
              <div className="flex flex-wrap gap-3">
                <a
                  href={SOCIAL_LINKS.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Uveraa on Instagram"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:opacity-70 transition-opacity flex-shrink-0"
                  style={{ background: '#2A2A2A' }}
                >
                  <Image src="/social-insta.svg" alt="" width={18} height={18} unoptimized />
                </a>
                <a
                  href={SOCIAL_LINKS.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Uveraa on Facebook"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:opacity-70 transition-opacity flex-shrink-0"
                  style={{ background: '#2A2A2A' }}
                >
                  <Facebook size={18} color="#FFFFFF" />
                </a>
              </div>
            </div>

            {/* Company */}
            <div>
              <p className="text-base font-semibold text-white mb-5">Company</p>
              {[
                { label: 'About us', href: '/about' },
                { label: 'Pricing', href: '/pricing' },
                { label: 'Contact us', href: '/contact' },
                { label: 'Testimonials', href: '#testimonials' },
              ].map((l) => (
                <p key={l.label} className="text-sm mb-3">
                  <Link href={l.href} className="hover:opacity-70 transition-opacity" style={{ color: 'rgba(255,255,255,0.7)' }}>{l.label}</Link>
                </p>
              ))}
            </div>

            {/* Support */}
            <div>
              <p className="text-base font-semibold text-white mb-5">Support</p>
              {[
                { label: 'Terms of service', href: '/terms' },
                { label: 'Privacy policy', href: '/privacy' },
                { label: 'Refund policy', href: '/refund' },
                { label: 'Chat on WhatsApp', href: 'https://wa.me/919536199000' },
              ].map((l) => (
                <p key={l.label} className="text-sm mb-3">
                  <Link href={l.href} className="hover:opacity-70 transition-opacity" style={{ color: 'rgba(255,255,255,0.7)' }}>{l.label}</Link>
                </p>
              ))}
            </div>

            {/* Newsletter */}
            <div>
              <p className="text-base font-semibold text-white mb-5">Stay up to<br />date</p>
              <div className="flex items-center rounded-xl overflow-hidden border" style={{ borderColor: '#333', background: '#1E1E1E' }}>
                <input
                  type="email"
                  placeholder="Your email address"
                  className="flex-1 bg-transparent px-4 py-3 text-sm text-white placeholder-[#555] outline-none min-w-0"
                />
                <button className="px-4 py-3 text-white hover:opacity-70 transition-opacity flex-shrink-0">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 2L11 13M22 2L15 22 11 13 2 9l20-7z" /></svg>
                </button>
              </div>
            </div>

          </div>
        </div>
      </footer>
    </div>
  );
}

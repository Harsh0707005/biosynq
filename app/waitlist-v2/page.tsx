"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Space_Mono } from "next/font/google";
import ReCAPTCHA from "react-google-recaptcha";
import { WaitlistCustomSelect } from "@/components/waitlist/WaitlistCustomSelect";
import { RESONANCE_OPTIONS } from "@/lib/waitlist-resonance";

const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-space-mono",
  display: "swap",
});

const RECAPTCHA_SITE_KEY = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY ?? "";

const COHORT_PERKS = [
  { strong: "₹0 to reserve your spot.", rest: " No card. No obligation. Just priority access." },
  { strong: "Blood work at just ₹1,200.", rest: " Fully redeemable when you purchase your personalised supplement plan." },
  { strong: "10% founding cohort discount", rest: " on your subscription when you begin after your blood work report." },
  { strong: "Dietitian and clinical team access", rest: " included throughout your journey. Real experts, not chatbots." },
  { strong: "Curated Uveraa Welcome Kit", rest: " included with your first month's delivery." },
  { strong: "A direct line to the founder.", rest: " Shape what we build next." },
] as const;

const GENDER_OPTIONS = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "other", label: "Other" },
] as const;

type FormData = {
  name: string;
  gender: string;
  resonance: string[];
  age: string;
  phoneNumber: string;
  email: string;
};

const SYMPTOMS = [
  { src: "symptom-energy.jpg", alt: "Tired Indian man on couch", tag: "01 · Fatigue", label: "Crashing by 3 PM. Every day." },
  { src: "symptom-sleep.jpg", alt: "Indian woman awake at night", tag: "02 · Sleep", label: "Tired all day. Wired all night." },
  { src: "symptom-fog.jpg", alt: "Stressed Indian woman at laptop", tag: "03 · Brain fog", label: "Three coffees in. Still blank." },
  { src: "symptom-weight.jpg", alt: "Indian man frustrated with weight", tag: "04 · Stubborn weight", label: "Gym 5x a week. Belly: still here." },
  { src: "symptom-hair.jpg", alt: "Indian woman concerned about hair fall", tag: "05 · Hair & skin", label: "Hair leaving. Skin acting up." },
  { src: "symptom-cravings.jpg", alt: "Indian man at fridge late night", tag: "06 · Cravings", label: "Sugar at 11 PM. Like a personality trait." },
] as const;

const ROOT_CAUSES = [
  { icon: "⚡", title: "Insulin resistance", desc: "Fat cells locked. Dieting makes it worse." },
  { icon: "🔥", title: "Thyroid drift", desc: "Metabolism stuck on power-saving mode." },
  { icon: "⏳", title: "High cortisol", desc: "Belly fat is literally a stress response." },
  { icon: "💧", title: "Silent inflammation", desc: "Blocks fat burn at the cellular level." },
] as const;

const STEPS = [
  {
    n: "STEP 01",
    title: "We come to you.",
    desc: "A 10-minute blood draw at your doorstep. No queues. No lab visits.",
    tags: ["Home visit", "Morning slots", "10 min"],
  },
  {
    n: "STEP 02",
    title: "We decode 40+ markers.",
    desc: "Hormonal, metabolic, inflammatory, nutritional — explained in plain English.",
    tags: ["48hr turnaround", "Plain English", "Doctor-reviewed"],
  },
  {
    n: "STEP 03",
    title: "One sachet, every day.",
    desc: "Precision-dosed for your biology. Reformulated every 30 days as your blood changes.",
    tags: ["1 sachet daily", "Monthly reform", "Dietitian on call"],
  },
] as const;

const REPORT_ROWS = [
  {
    name: "HOMA-IR",
    num: "3.0",
    ref: "/ <2.0",
    pill: "High",
    pillClass: "pill-hi",
    desc: "Insulin resistance. Your fat cells aren't responding — added: low-GI plan + chromium, berberine.",
  },
  {
    name: "TSH",
    num: "4.2",
    ref: "/ <2.5",
    pill: "Watch",
    pillClass: "pill-md",
    desc: "Subclinical thyroid drift slowing metabolism — added: selenium + iodine; recheck in 90 days.",
  },
  {
    name: "hsCRP",
    num: "6.1",
    ref: "/ <1.0",
    pill: "High",
    pillClass: "pill-hi",
    desc: "Chronic inflammation suppressing satiety signals — added: omega-3 EPA/DHA + curcumin.",
  },
  {
    name: "Vitamin D",
    num: "11",
    ref: "/ 40–60",
    pill: "Low",
    pillClass: "pill-hi",
    desc: "Severe deficiency. Reducing recovery + testosterone — added: D3 60,000 IU weekly, 8 weeks.",
  },
] as const;

const REVIEWS = [
  {
    img: "reviewer-1.jpg",
    name: "Priya M.",
    meta: "29 · Bengaluru",
    quote:
      "I was eating 'clean' for years. My TSH was the issue. The sachet fixed what diets couldn't.",
    marker: "TSH",
    before: "5.8",
    after: "2.1",
  },
  {
    img: "reviewer-2.jpg",
    name: "Karan S.",
    meta: "34 · Mumbai",
    quote: "Vit D 11. No wonder I crashed by 3 PM every day. Two months in, energy back, focus back.",
    marker: "Vit D ng/mL",
    before: "11",
    after: "38",
  },
  {
    img: "reviewer-3.jpg",
    name: "Anjali R.",
    meta: "31 · Delhi NCR",
    quote: "My HOMA-IR was 3.4. The sachet + diet plan dropped it in 90 days. Lost 6 kg without trying.",
    marker: "HOMA-IR",
    before: "3.4",
    after: "1.6",
  },
] as const;

const TRUST_ITEMS = [
  "NABL-partnered labs",
  "FSSAI registered",
  "Clinical dietitians on call",
  "Built for Indian bodies",
  "48hr report turnaround",
] as const;

const OFFER_ITEMS = [
  { bold: "40+ marker blood panel", rest: " — ₹1,200, fully redeemable blood-test" },
  { bold: "10% founding-cohort discount", rest: " — on your kit purchase" },
  { bold: "Daily sachet", rest: " — precision-dosed to your blood" },
  { bold: "Clinical dietitian access", rest: " — real experts, not chatbots" },
  { bold: "Welcome Kit", rest: " — with your first month's delivery" },
  { bold: "Direct line to the founder", rest: " — your feedback writes our roadmap" },
] as const;

const FAQ_ITEMS = [
  {
    q: "Is this just another multivitamin?",
    a: (
      <>
        No. Multivitamins are the same blend for everyone. Uveraa is built from <em>your</em> blood — 40+ markers,
        then a sachet dosed only to what your body actually needs. Reformulated every 30 days.
      </>
    ),
  },
  {
    q: "What does the blood test cover?",
    a: "40+ markers across hormonal (TSH, cortisol, testosterone), metabolic (HOMA-IR, lipids, glucose), inflammatory (hsCRP, ferritin) and nutritional (B12, D, iron, magnesium) categories.",
  },
  {
    q: "Is the blood test done at home?",
    a: "Yes. A certified phlebotomist comes to you, morning slots, 10 minutes. No lab visits, no queues.",
  },
  {
    q: "How is the sachet different from buying supplements?",
    a: "One sachet replaces 4–6 separate bottles. Precision dosed to your bloodwork — no guessing dosages, no expired bottles, no over-supplementing.",
  },
  {
    q: "What does ₹0 to reserve mean?",
    a: "You pay nothing today. When we confirm your slot, blood work is ₹1,200 — fully redeemable against your first month. Cancel anytime before draw.",
  },
  {
    q: "How soon will I see results?",
    a: "Most members report energy and sleep changes within 3–4 weeks. We re-test markers at 90 days to confirm and reformulate.",
  },
  {
    q: "Is my health data confidential?",
    a: "Yes. Your bloodwork and report are encrypted, never shared, and deletable on request. India DPDP Act compliant.",
  },
] as const;

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    gtag?: (...args: unknown[]) => void;
  }
}

function trackCta(location: string) {
  if (typeof window !== "undefined" && window.fbq) {
    window.fbq("trackCustom", "CTAClick", { location });
  }
  if (typeof window !== "undefined" && window.gtag) {
    window.gtag("event", "cta_click", { event_label: location });
  }
}

function trackLead() {
  if (typeof window !== "undefined" && window.fbq) {
    window.fbq("track", "Lead", { content_name: "Founding Spot" });
  }
  if (typeof window !== "undefined" && window.gtag) {
    window.gtag("event", "generate_lead", { event_category: "form", value: 1 });
  }
}

function CtaArrow() {
  return <span className="arr">→</span>;
}

function CtaLabel() {
  return <span>Get My Supplement Plan — ₹0 to reserve</span>;
}

type CtaLinkProps = {
  cta: string;
  className?: string;
  block?: boolean;
  onClick?: () => void;
};

function CtaLink({ cta, className = "btn", block, onClick }: CtaLinkProps) {
  const cls = block ? `${className} btn-block` : className;
  return (
    <a
      href="#join"
      className={cls}
      data-cta={cta}
      onClick={(e) => {
        trackCta(cta);
        if (onClick) {
          e.preventDefault();
          onClick();
        }
      }}
    >
      <CtaLabel />
      <CtaArrow />
    </a>
  );
}

type RevealSectionProps = {
  idx: number;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
  as?: "section" | "footer";
};

function RevealSection({ idx, className = "", style, children, as = "section" }: RevealSectionProps) {
  const ref = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            setVisible(true);
            obs.unobserve(e.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const cls = `rv${visible ? " vs" : ""}${className ? ` ${className}` : ""}`;
  const Tag = as;

  return (
    <Tag ref={ref as React.RefObject<HTMLElement>} className={cls} data-rv-idx={idx} style={style}>
      {children}
    </Tag>
  );
}

export default function WaitlistV2Page() {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const joinRef = useRef<HTMLElement>(null);
  const recaptchaRef = useRef<ReCAPTCHA>(null);

  const [isFull, setIsFull] = useState(false);
  const [stickyHidden, setStickyHidden] = useState(false);
  const [faqOpen, setFaqOpen] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState<FormData>({
    name: "",
    gender: "",
    resonance: [],
    age: "",
    phoneNumber: "",
    email: "",
  });

  useEffect(() => {
    const prev = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = "smooth";
    return () => {
      document.documentElement.style.scrollBehavior = prev;
    };
  }, []);

  useEffect(() => {
    fetch("/api/waitlist")
      .then((r) => r.json())
      .then((d: { isFull?: boolean }) => setIsFull(Boolean(d.isFull)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const join = joinRef.current;
    if (!join) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry) setStickyHidden(entry.isIntersecting);
      },
      { threshold: 0.15 },
    );
    obs.observe(join);
    return () => obs.disconnect();
  }, []);

  const scrollToJoin = useCallback(() => {
    document.getElementById("join")?.scrollIntoView({ behavior: "smooth" });
  }, []);

  const openForm = useCallback(() => {
    if (!isFull) setShowForm(true);
  }, [isFull]);

  const toggleResonance = (value: string) => {
    setForm((f) => {
      const has = f.resonance.includes(value);
      return {
        ...f,
        resonance: has ? f.resonance.filter((v) => v !== value) : [...f.resonance, value],
      };
    });
  };

  const toggleFaq = useCallback((index: number) => {
    setFaqOpen((prev) => (prev === index ? null : index));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    if (isFull) {
      setFormError("Waitlist is full. We've reached our 200 founding member limit.");
      return;
    }

    if (!form.gender) {
      setFormError("Please select your gender.");
      return;
    }
    if (!form.age.trim()) {
      setFormError("Please enter your age.");
      return;
    }
    if (form.resonance.length === 0) {
      setFormError("Please select at least one option.");
      return;
    }

    const captchaToken = recaptchaRef.current?.getValue() ?? null;
    if (RECAPTCHA_SITE_KEY && !captchaToken) {
      setFormError("Please complete the captcha.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, captchaToken }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        recaptchaRef.current?.reset();
        setFormError(data.error ?? "Something went wrong. Please try again.");
        return;
      }
      trackLead();
      router.push("/waitlist/thank-you");
    } catch {
      recaptchaRef.current?.reset();
      setFormError("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div ref={rootRef} className={`waitlist-v2-root waitlist-v2-sticky-pad ${spaceMono.variable}`}>
      <nav className="nv">
        <div className="ct nv-in">
          <a href="#top" className="nv-lg">
            <Image src="/waitlist-v2/images/logo.png" alt="Uveraa" width={30} height={30} />
            uveraa
          </a>
          <div className="nv-r">
            <span className="nv-meta">200 founding spots · India launch</span>
            <a
              href="#join"
              className="nv-cta"
              data-cta="nav"
              onClick={(e) => {
                trackCta("nav");
                e.preventDefault();
                scrollToJoin();
              }}
            >
              Get my plan — ₹0
            </a>
          </div>
        </div>
      </nav>

      <section className="hero" id="top">
        <div className="ct">
          <div className="hero-grid">
            <div>
              <span className="eyebrow">
                <span
                  style={{
                    display: "inline-block",
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    background: "var(--carrot)",
                  }}
                />
                Founding cohort · 200 spots
              </span>
              <h1>
                Your biology is
                <br />
                the <em>blueprint.</em>
              </h1>
              <p className="sub">
                India&apos;s first blood-work-based precision nutrition &amp; 30-day supplement package. We test 40+
                markers, then build one daily sachet — precisely dosed for <em>your</em> body. Reformulated every month
                as your biology changes.
              </p>
              <div className="hero-stats">
                <div className="hero-stat">
                  <div className="v">40+</div>
                  <div className="l">Biomarkers</div>
                </div>
                <div className="hero-stat">
                  <div className="v">1</div>
                  <div className="l">Daily sachet</div>
                </div>
                <div className="hero-stat">
                  <div className="v">₹0</div>
                  <div className="l">To reserve</div>
                </div>
              </div>
              <div className="hero-cta-row">
                <CtaLink cta="hero" />
                <span className="scarcity">
                  <span className="pulse" />
                  200 founding spots · filling fast
                </span>
              </div>
            </div>
            <div className="hero-img">
              <Image
                src="/waitlist-v2/images/hero.jpg"
                alt="A young Indian woman reviewing her health biomarkers on a phone with a Uveraa sachet on the table"
                fill
                priority
                sizes="(min-width: 900px) 50vw, 100vw"
                style={{ objectFit: "cover" }}
              />
              <div className="hero-badge">
                <div className="ic">🩸</div>
                <div className="tx">
                  <b>Blood-work first.</b>
                  Built for Indian bodies.
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <RevealSection idx={0} className="sec sec-alt">
        <div className="ct">
          <div className="sec-head">
            <span className="eyebrow">Is this you?</span>
            <h2>
              The signs your body keeps sending. <em>And what they actually mean.</em>
            </h2>
            <p>
              You&apos;re not lazy. You&apos;re not &quot;just stressed.&quot; The fatigue, the dull skin, the missing
              energy — these are deficiencies with names, and your blood already knows which ones.
            </p>
          </div>
          <div className="sym-grid">
            {SYMPTOMS.map((s) => (
              <a key={s.src} href="#join" className="sym" onClick={() => trackCta("symptoms-card")}>
                <Image
                  src={`/waitlist-v2/images/${s.src}`}
                  alt={s.alt}
                  fill
                  sizes="(min-width: 768px) 33vw, 50vw"
                  style={{ objectFit: "cover" }}
                />
                <div className="lab">
                  <span className="tag">{s.tag}</span>
                  {s.label}
                </div>
              </a>
            ))}
          </div>
          <div className="sym-cta">
            <CtaLink cta="symptoms" />
          </div>
        </div>
      </RevealSection>

      <RevealSection idx={1} className="sec">
        <div className="ct">
          <div className="sec-head">
            <span className="eyebrow">The root cause</span>
            <h2>
              The problem isn&apos;t your effort. It&apos;s your <em>data.</em>
            </h2>
            <p>No diet or workout overrides broken hormonal signals. You need to see your blood first.</p>
          </div>
          <div className="rc-grid">
            {ROOT_CAUSES.map((rc) => (
              <div key={rc.title} className="rc">
                <div className="rc-ic">{rc.icon}</div>
                <h4>{rc.title}</h4>
                <p>{rc.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </RevealSection>

      <RevealSection idx={2} className="sec sec-alt">
        <div className="ct">
          <div className="sec-head">
            <span className="eyebrow">How it works</span>
            <h2>
              Three steps. One sachet. <em>Zero guesswork.</em>
            </h2>
          </div>
          <div className="steps">
            {STEPS.map((step) => (
              <div key={step.n} className="step">
                <div className="step-n">{step.n}</div>
                <h4>{step.title}</h4>
                <p>{step.desc}</p>
                <div className="step-tags">
                  {step.tags.map((tag) => (
                    <span key={tag} className="step-tag">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="sym-cta">
            <CtaLink cta="how" />
          </div>
        </div>
      </RevealSection>

      <RevealSection idx={3} className="sec">
        <div className="ct">
          <div className="sec-head">
            <span className="eyebrow">Your report preview</span>
            <h2>
              Not a confusing PDF. <em>An answer.</em>
            </h2>
            <p>Every marker. Every status. Every action — translated for your body.</p>
          </div>
          <div className="rep-grid">
            <div className="rep-img">
              <Image
                src="/waitlist-v2/images/bloodwork.jpg"
                alt="Indian medical lab blood test report on a desk"
                fill
                sizes="(min-width: 900px) 50vw, 100vw"
                style={{ objectFit: "cover" }}
              />
            </div>
            <div className="rep-card">
              <h3>Uveraa Blood Snapshot</h3>
              <div className="sub">Sample · 4 of 40+ markers</div>
              {REPORT_ROWS.map((row) => (
                <div key={row.name} className="rep-row">
                  <div className="top">
                    <span className="nm">{row.name}</span>
                    <span className="vl">
                      <span className="num">{row.num}</span>
                      <span className="ref">{row.ref}</span>
                    </span>
                    <span className={`pill ${row.pillClass}`}>{row.pill}</span>
                  </div>
                  <div className="desc">{row.desc}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="sym-cta">
            <CtaLink cta="report" />
          </div>
        </div>
      </RevealSection>

      <RevealSection idx={4} className="sec sec-alt">
        <div className="ct">
          <div className="sec-head">
            <span className="eyebrow">Real reviews</span>
            <h2>
              The moment they discovered <em>why.</em>
            </h2>
            <p>Indians, real bloodwork, real shifts in 90 days.</p>
          </div>
          <div className="rev-rail">
            {REVIEWS.map((rev) => (
              <div key={rev.name} className="rev">
                <div className="rev-hd">
                  <div className="rev-av">
                    <Image
                      src={`/waitlist-v2/images/${rev.img}`}
                      alt={rev.name}
                      width={48}
                      height={48}
                      style={{ objectFit: "cover", width: "100%", height: "100%" }}
                    />
                  </div>
                  <div>
                    <div className="rev-nm">{rev.name}</div>
                    <div className="rev-mt">{rev.meta}</div>
                  </div>
                </div>
                <p className="rev-q">&quot;{rev.quote}&quot;</p>
                <div className="rev-mk">
                  <div>
                    <div className="lab">{rev.marker}</div>
                  </div>
                  <div className="ch">
                    <span className="b4">{rev.before}</span>
                    <span className="af">→ {rev.after}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </RevealSection>

      <RevealSection idx={5} className="sec" style={{ paddingTop: 32, paddingBottom: 32 }}>
        <div className="ct">
          <div className="trust">
            {TRUST_ITEMS.map((label) => (
              <span key={label} className="trust-it">
                <span className="ic">✓</span> {label}
              </span>
            ))}
          </div>
        </div>
      </RevealSection>

      <RevealSection idx={6} className="sec sec-alt">
        <div className="ct">
          <div className="sec-head" style={{ textAlign: "center", margin: "0 auto 28px" }}>
            <span className="eyebrow" style={{ justifyContent: "center" }}>
              Founding cohort
            </span>
            <h2>
              What you get for <em>₹0</em> today.
            </h2>
          </div>
          <div className="offer-wrap">
            <div className="offer">
              <span className="offer-tag">200 spots only</span>
              <h3>Uveraa Founding Membership</h3>
              <p className="lead">No payment to reserve. Blood work fully redeemable.</p>
              <ul className="offer-list">
                {OFFER_ITEMS.map((item) => (
                  <li key={item.bold}>
                    <span className="ck">✓</span>
                    <span>
                      <b>{item.bold}</b>
                      {item.rest}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="offer-price">
                <div className="lf">
                  <div className="l">Reserve today</div>
                  <div className="am">
                    <s>₹2,499</s>₹0
                  </div>
                </div>
                <span className="save">100% OFF</span>
              </div>
              <CtaLink cta="offer" block onClick={scrollToJoin} />
              <div className="cta-fine">
                <span>✓ ₹0 today</span>
                <span className="dt" />
                <span>✓ Cancel anytime</span>
                <span className="dt" />
                <span>✓ Bloodwork fully redeemable</span>
              </div>
            </div>
          </div>
        </div>
      </RevealSection>

      <section ref={joinRef} className="join-sec" id="join">
        <div className="ct">
          <div className="join-layout">
            <div className="join-left">
              <span className="eyebrow">Founding Cohort · 200 Spots</span>
              <h2 className="join-heading serif">
                Stop guessing.
                <br />
                Start with <em>your blood.</em>
              </h2>
              <p className="join-desc">
                200 exclusive spots for those ready to upgrade and shape Uveraa with us. Early access. Early-bird
                pricing. A direct line to our team.
              </p>
              <div className="join-perks">
                {COHORT_PERKS.map((perk) => (
                  <div key={perk.strong} className="join-perk">
                    <span className="join-perk-dot" />
                    <p>
                      <strong>{perk.strong}</strong>
                      {perk.rest}
                    </p>
                  </div>
                ))}
              </div>
            </div>
            <div className="join-card">
              <div className="join-card-kicker">Founding Member Pricing</div>
              <div className="join-offer-rows">
                <div className="join-offer-row">
                  <span className="join-offer-label">
                    <span>🩸</span> Blood Work (40+ biomarkers)
                  </span>
                  <span className="join-offer-val green">₹1,200 Redeemable</span>
                </div>
                <div className="join-offer-row">
                  <span className="join-offer-label">
                    <span>🎁</span> 10% Founding Cohort Discount
                  </span>
                  <span className="join-offer-val green">On Subscription</span>
                </div>
                <div className="join-offer-row">
                  <span className="join-offer-label">
                    <span>👩‍⚕️</span> Dietitian &amp; Clinical Team
                  </span>
                  <span className="join-offer-val inc">Inclusive</span>
                </div>
                <div className="join-offer-row">
                  <span className="join-offer-label">
                    <span>📦</span> Curated Welcome Kit
                  </span>
                  <span className="join-offer-val inc">Inclusive</span>
                </div>
              </div>
              <div className="join-price-block">
                <div className="join-price-range">
                  ₹2,000 – ₹3,500<span> /month</span>
                </div>
                <div className="join-price-note">
                  Personalised to your blood work. No two plans are the same.
                </div>
              </div>
              {isFull ? (
                <div className="join-full">Waitlist full — 200 / 200 spots taken.</div>
              ) : (
                <button type="button" className="btn join-card-cta" onClick={openForm}>
                  Claim My Founding Spot →
                </button>
              )}
              <div className="join-card-fine">
                Reserve your spot at ₹0. Pay for blood work. Redeem when you subscribe.
              </div>
              <div className="join-counter">🔥 Spots are filling — limited to 200 founding members</div>
            </div>
          </div>
        </div>
      </section>

      <RevealSection idx={7} className="sec">
        <div className="ct">
          <div className="sec-head" style={{ textAlign: "center", margin: "0 auto 24px" }}>
            <span className="eyebrow" style={{ justifyContent: "center" }}>
              Questions
            </span>
            <h2>
              You&apos;re probably <em>wondering...</em>
            </h2>
          </div>
          <div className="faq">
            {FAQ_ITEMS.map((item, i) => (
              <div key={item.q} className={`faq-it${faqOpen === i ? " op" : ""}`}>
                <button type="button" className="faq-q" onClick={() => toggleFaq(i)}>
                  {item.q}
                  <span className="faq-tg">+</span>
                </button>
                <div className="faq-a">
                  <div className="faq-ai">{item.a}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </RevealSection>

      <RevealSection idx={8} className="fcta">
        <div className="ct">
          <span className="eyebrow" style={{ justifyContent: "center" }}>
            Ready?
          </span>
          <h2 style={{ marginTop: 14 }}>
            Stop guessing.
            <br />
            Find your <em>blueprint.</em>
          </h2>
          <p>40+ biomarkers. One daily sachet. Built on your blood — not someone else&apos;s body.</p>
          <CtaLink cta="final" onClick={scrollToJoin} />
          <div className="cta-fine">
            <span>200 spots only</span>
            <span className="dt" />
            <span>Home collection</span>
            <span className="dt" />
            <span>Results in 48 hrs</span>
          </div>
        </div>
      </RevealSection>

      <footer className="ftr">
        <div className="ct ftr-in">
          <a href="#top" className="ftr-lg">
            <Image src="/waitlist-v2/images/logo.png" alt="" width={22} height={22} />
            uveraa
          </a>
          <div className="ftr-lk">
            <a href="#">Privacy</a>
            <a href="#">Terms</a>
            <a href="mailto:hello@uveraa.com">Contact</a>
          </div>
          <div className="ftr-cp">© 2026 Uveraa. India&apos;s first blood-work-based precision nutrition.</div>
        </div>
      </footer>

      <div className={`sticky${stickyHidden ? " hide" : ""}`} id="sticky">
        <a
          href="#join"
          className="btn"
          data-cta="sticky"
          onClick={(e) => {
            trackCta("sticky");
            e.preventDefault();
            openForm();
          }}
        >
          <CtaLabel />
          <CtaArrow />
        </a>
      </div>

      {showForm ? (
        <div
          className="wl-modal-backdrop"
          role="presentation"
          onClick={(e) => e.target === e.currentTarget && setShowForm(false)}
        >
          <div className="wl-modal-panel">
            <button
              type="button"
              className="wl-modal-close"
              onClick={() => setShowForm(false)}
              aria-label="Close"
            >
              ×
            </button>
            <h3 className="wl-modal-title serif">Join the Founding Cohort</h3>
            <p className="wl-modal-subtitle">Quick details to reserve your spot.</p>
            {formError ? <div className="wl-modal-error">{formError}</div> : null}
            <form onSubmit={handleSubmit}>
              <div className="wl-modal-field">
                <label className="wl-modal-label" htmlFor="wl-v2-name">
                  Full Name
                </label>
                <input
                  id="wl-v2-name"
                  className="wl-modal-input"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Your name"
                />
              </div>
              <div className="wl-modal-field">
                <label className="wl-modal-label" htmlFor="wl-v2-gender">
                  Gender
                </label>
                <input id="wl-v2-gender" type="hidden" value={form.gender} required readOnly />
                <WaitlistCustomSelect
                  value={form.gender}
                  onChange={(value) => setForm({ ...form, gender: value })}
                  options={GENDER_OPTIONS}
                  placeholder="Select gender"
                  ariaLabel="Select gender"
                />
              </div>
              <div className="wl-modal-field">
                <label className="wl-modal-label" htmlFor="wl-v2-age">
                  Age
                </label>
                <input
                  id="wl-v2-age"
                  className="wl-modal-input"
                  type="number"
                  required
                  min={14}
                  max={100}
                  value={form.age}
                  onChange={(e) => setForm({ ...form, age: e.target.value })}
                  placeholder="Your age"
                />
              </div>
              <div className="wl-modal-field">
                <label className="wl-modal-label" htmlFor="wl-v2-email">
                  Email Address
                </label>
                <input
                  id="wl-v2-email"
                  className="wl-modal-input"
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="you@example.com"
                />
              </div>
              <div className="wl-modal-field">
                <label className="wl-modal-label" htmlFor="wl-v2-phone">
                  WhatsApp Number
                </label>
                <input
                  id="wl-v2-phone"
                  className="wl-modal-input"
                  type="tel"
                  required
                  value={form.phoneNumber}
                  onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
                  placeholder="Enter your WhatsApp number"
                />
              </div>
              <div className="wl-modal-field">
                <fieldset style={{ border: "none", margin: 0, padding: 0 }}>
                  <legend className="wl-modal-label">What resonates with you most? 👇</legend>
                  <div className="wl-modal-mc" role="group" aria-label="What resonates with you most">
                    {RESONANCE_OPTIONS.map((opt) => (
                      <label
                        key={opt.value}
                        className={`wl-modal-mc-opt${form.resonance.includes(opt.value) ? " sel" : ""}`}
                      >
                        <input
                          type="checkbox"
                          checked={form.resonance.includes(opt.value)}
                          onChange={() => toggleResonance(opt.value)}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </div>
              {RECAPTCHA_SITE_KEY ? (
                <div className="wl-modal-captcha">
                  <ReCAPTCHA ref={recaptchaRef} sitekey={RECAPTCHA_SITE_KEY} />
                </div>
              ) : null}
              <button type="submit" className="btn wl-modal-submit" disabled={submitting}>
                {submitting ? "Reserving your spot..." : "Reserve My Spot"}
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

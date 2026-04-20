"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Instrument_Serif, Outfit, Space_Mono } from "next/font/google";
import ReCAPTCHA from "react-google-recaptcha";
import styles from "./waitlist.module.css";
import { WaitlistFooterLogo, WaitlistNavLogo } from "./WaitlistLogos";
import { RESONANCE_OPTIONS } from "@/lib/waitlist-resonance";

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
  display: "swap",
});

const outfit = Outfit({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-outfit",
  display: "swap",
});

const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-space-mono",
  display: "swap",
});

const RECAPTCHA_SITE_KEY = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY ?? "";
const VIDEO_EMBED_URL = process.env.NEXT_PUBLIC_WAITLIST_VIDEO_EMBED_URL ?? "";

const COHORT_TARGET_MS = new Date("2026-04-19T00:00:00+05:30").getTime();

const MARQUEE_ITEMS = [
  "Blood-test personalized",
  "Monthly reformulation",
  "Single daily sachet",
  "Transparent dosing",
  "Made for India",
  "Science-first",
  "No fillers",
];

const FAQ_ITEMS: { q: string; a: string }[] = [
  {
    q: "What do founding members actually get?",
    a: "Priority access before public launch, founding-member pricing locked for life, a direct feedback channel with our science and product team, and early-member perks we'll announce closer to April 19.",
  },
  {
    q: "Is there any cost to join the waitlist?",
    a: "None at all. No card, no commitment. You're reserving priority access. When the cohort opens, you'll be first to access Uveraa at the lowest price it will ever be.",
  },
  {
    q: "How is this different from a generic multivitamin?",
    a: "A generic multivitamin is built for a statistical average human. Uveraa is built from your blood data — your specific deficiencies, your goals, your biology. And it recalibrates monthly. Think of it as the difference between off-the-rack and made-to-measure.",
  },
  {
    q: "Do I need to take a blood test?",
    a: "Yes — it's the foundation. We provide a simple at-home kit or partner lab access covering 40+ biomarkers. Takes under 10 minutes. Results within days. Without data, we'd just be guessing like everyone else.",
  },
  {
    q: "What if I want to cancel later?",
    a: "Walk away anytime. No lock-in, no penalties, no guilt trip. We'd rather earn your trust monthly than trap you in a contract you resent.",
  },
  {
    q: "How does the monthly reformulation work?",
    a: "As you retest (recommended quarterly), we adjust your formula based on updated biomarkers, seasonal patterns, lifestyle shifts, and your evolving health goals. Your second pack is smarter than your first. Your sixth is smarter than your second.",
  },
];

type FormData = {
  name: string;
  gender: string;
  resonance: string[];
  age: string;
  phoneNumber: string;
  email: string;
};

type SelectOption = { value: string; label: string };

const GENDER_OPTIONS: SelectOption[] = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "other", label: "Other" },
];

type RvKey = "problem" | "video" | "how" | "benefits" | "cohort" | "faq" | "final";

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function CustomSelect({
  value,
  onChange,
  options,
  placeholder,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder: string;
  ariaLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selectedLabel = options.find((o) => o.value === value)?.label ?? "";

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  return (
    <div ref={rootRef} className={styles.customSelect}>
      <button
        type="button"
        className={`${styles.customSelectTrigger} ${value ? "" : styles.customSelectPlaceholder}`}
        onClick={() => setOpen((s) => !s)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        <span>{selectedLabel || placeholder}</span>
        <span className={`${styles.customSelectChevron} ${open ? styles.customSelectChevronOpen : ""}`}>▾</span>
      </button>
      {open ? (
        <div className={styles.customSelectMenu} role="listbox" aria-label={ariaLabel}>
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="option"
              aria-selected={value === opt.value}
              className={`${styles.customSelectOption} ${value === opt.value ? styles.customSelectOptionActive : ""}`}
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function WaitlistPage() {
  const router = useRouter();
  const fontClass = `${outfit.className} ${instrumentSerif.variable} ${spaceMono.variable}`;

  const [showForm, setShowForm] = useState(false);
  const [isFull, setIsFull] = useState(false);
  const [form, setForm] = useState<FormData>({ name: "", gender: "", resonance: [], age: "", phoneNumber: "", email: "" });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const recaptchaRef = useRef<ReCAPTCHA>(null);

  const [navScrolled, setNavScrolled] = useState(false);
  const [cd, setCd] = useState({ d: "00", h: "00", m: "00", s: "00" });
  const [faqOpen, setFaqOpen] = useState<number | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [rv, setRv] = useState<Record<RvKey, boolean>>({
    problem: false,
    video: false,
    how: false,
    benefits: false,
    cohort: false,
    faq: false,
    final: false,
  });

  const rootRef = useRef<HTMLDivElement>(null);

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
      .then((d) => setIsFull(d.isFull))
      .catch(() => {});
  }, []);

  const tickCountdown = useCallback(() => {
    const n = Math.max(0, COHORT_TARGET_MS - Date.now());
    setCd({
      d: pad2(Math.floor(n / 86400000)),
      h: pad2(Math.floor((n % 86400000) / 3600000)),
      m: pad2(Math.floor((n % 3600000) / 60000)),
      s: pad2(Math.floor((n % 60000) / 1000)),
    });
  }, []);

  useEffect(() => {
    tickCountdown();
    const t = setInterval(tickCountdown, 1000);
    return () => clearInterval(t);
  }, [tickCountdown]);

  useEffect(() => {
    const onScroll = () => setNavScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const els = root.querySelectorAll<HTMLElement>("[data-waitlist-rv]");
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          const el = e.target as HTMLElement;
          const id = el.dataset.waitlistRv as RvKey | undefined;
          if (id) setRv((s) => ({ ...s, [id]: true }));
          obs.unobserve(el);
        });
      },
      { threshold: 0.08 },
    );
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);

  const scrollToId = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  const toggleResonance = (value: string) => {
    setForm((f) => {
      const has = f.resonance.includes(value);
      return {
        ...f,
        resonance: has ? f.resonance.filter((v) => v !== value) : [...f.resonance, value],
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (form.resonance.length === 0) {
      setError("Please select at least one option.");
      return;
    }

    const captchaToken = recaptchaRef.current?.getValue() ?? null;
    if (RECAPTCHA_SITE_KEY && !captchaToken) {
      setError("Please complete the captcha.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, captchaToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        recaptchaRef.current?.reset();
        setError(data.error ?? "Something went wrong.");
        return;
      }
      router.push("/waitlist/thank-you");
    } catch {
      recaptchaRef.current?.reset();
      setError("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const openForm = () => {
    if (!isFull) setShowForm(true);
  };

  const rvClass = (key: RvKey) => `${styles.rv} ${rv[key] ? styles.rvVis : ""}`;

  const marqueeDoubled = [...MARQUEE_ITEMS, ...MARQUEE_ITEMS];

  return (
    <div ref={rootRef} className={`${styles.page} ${fontClass}`}>
      <nav className={`${styles.nav} ${navScrolled ? styles.navScrolled : ""}`} id="nav">
        <Link href="/" className={styles.navLogo} aria-label="Uveraa">
          <WaitlistNavLogo />
        </Link>
        <div className={styles.navLinks}>
          <button type="button" className={`${styles.navLink} ${styles.navLinkHideMobile}`} onClick={() => scrollToId("how")}>
            Process
          </button>
          <button
            type="button"
            className={`${styles.navLink} ${styles.navLinkHideMobile}`}
            onClick={() => scrollToId("benefits")}
          >
            Why Uveraa
          </button>
          <button type="button" className={`${styles.navLink} ${styles.navLinkHideMobile}`} onClick={() => scrollToId("faq")}>
            FAQ
          </button>
          <button type="button" className={styles.navJoin} onClick={() => scrollToId("join")}>
            Join Waitlist
          </button>
        </div>
      </nav>

      <section className={styles.hero} id="hero">
        <div className={styles.heroLeft}>
          <div className={styles.heroOverline}>Founding Cohort · April 19, 2026</div>
          <h1 className={styles.heroTitle}>
            Nutrition that
            <br />
            <em>knows</em> you.
          </h1>
          <p className={styles.heroBody}>
            Your body isn&apos;t average. Your supplements shouldn&apos;t be either. Uveraa decodes your blood to build daily
            nutrition packs that evolve with you — every single month.
          </p>
          <div className={styles.heroActions}>
            <button type="button" className={styles.btnFlame} onClick={() => scrollToId("join")}>
              Reserve Your Spot
              <span className={styles.arr}>→</span>
            </button>
            <button type="button" className={styles.btnLine} onClick={() => scrollToId("how")}>
              How it works
            </button>
          </div>
          <div className={styles.heroMeta}>
            <div>
              <div className={styles.heroMetaNum}>40+</div>
              <div className={styles.heroMetaLbl}>Biomarkers</div>
            </div>
            <div>
              <div className={styles.heroMetaNum}>1</div>
              <div className={styles.heroMetaLbl}>Daily Sachet</div>
            </div>
            <div>
              <div className={styles.heroMetaNum}>₹0</div>
              <div className={styles.heroMetaLbl}>To Join</div>
            </div>
          </div>
        </div>
        <div className={styles.heroRight}>
          <div className={styles.heroCardStack}>
            <div className={`${styles.hcard} ${styles.hcardBig}`}>
              <div className={styles.hcardEmoji}>🧬</div>
              <h3>Your Unique Formula</h3>
              <p>Built from your blood data. Not a quiz. Not a guess.</p>
            </div>
            <div className={styles.hcard}>
              <div className={styles.hcardLabel}>Sample Biomarker Read</div>
              <div className={styles.hcardRow}>
                <span className={styles.hcardName}>Vitamin D₃</span>
                <span className={styles.hcardVal}>18 ng/mL ↓</span>
              </div>
              <div className={styles.hcardBar}>
                <div className={styles.hcardBarFill} style={{ width: "28%" }} />
              </div>
              <div className={styles.hcardRow}>
                <span className={styles.hcardName}>B12</span>
                <span className={styles.hcardVal}>310 pg/mL</span>
              </div>
              <div className={styles.hcardBar}>
                <div className={styles.hcardBarFill} style={{ width: "52%" }} />
              </div>
              <div className={styles.hcardRow}>
                <span className={styles.hcardName}>Omega-3 Index</span>
                <span className={styles.hcardVal}>3.2% ↓</span>
              </div>
              <div className={styles.hcardBar}>
                <div className={styles.hcardBarFill} style={{ width: "22%" }} />
              </div>
            </div>
            <div className={`${styles.hcard} ${styles.hcardFooterNote}`}>
              <span>Formula adapts monthly →</span>
            </div>
          </div>
        </div>
      </section>

      <div className={styles.marquee}>
        <div className={styles.marqueeTrack}>
          {marqueeDoubled.map((label, i) => (
            <span key={`${label}-${i}`} className={styles.marqueeItem}>
              {label}
            </span>
          ))}
        </div>
      </div>

      <section className={`${styles.problemSection} ${styles.secPad} ${rvClass("problem")}`} id="problem" data-waitlist-rv="problem">
        <div className={styles.secInner}>
          <div className={styles.secLabel}>The Broken Model</div>
          <div className={styles.secHeading}>
            You&apos;ve been supplementing
            <br />
            in the dark.
          </div>
          <div className={styles.secDesc}>
            The supplement industry sells sameness to billions. Your biology doesn&apos;t work that way.
          </div>
          <div className={styles.problemGrid}>
            <div className={styles.problemCell}>
              <div className={styles.problemNum}>01</div>
              <h3>The Influencer Stack</h3>
              <p>
                You bought ashwagandha because a reel told you to. But your cortisol is fine — it&apos;s your D₃ that&apos;s
                tanked. You&apos;re solving someone else&apos;s problem.
              </p>
            </div>
            <div className={styles.problemCell}>
              <div className={styles.problemNum}>02</div>
              <h3>The Graveyard of Bottles</h3>
              <p>
                Six jars. Three expired. Two duplicates. One you can&apos;t even remember buying. This isn&apos;t a health
                routine — it&apos;s expensive chaos.
              </p>
            </div>
            <div className={styles.problemCell}>
              <div className={styles.problemNum}>03</div>
              <h3>The Static Formula</h3>
              <p>
                Your needs shift with stress, seasons, diet, and age. But your supplements haven&apos;t changed since 2023.
                That&apos;s not wellness — that&apos;s inertia.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className={`${styles.videoBreak} ${rvClass("video")}`} id="video" data-waitlist-rv="video">
        <div className={styles.videoContainer}>
          <div className={styles.videoTopText}>
            <h2>
              See why we built
              <br />
              Uveraa.
            </h2>
            <p>2 Min · The Science</p>
          </div>
          <div className={styles.videoFrame}>
            {videoPlaying && VIDEO_EMBED_URL ? (
              <iframe title="Uveraa" src={VIDEO_EMBED_URL} allow="autoplay; encrypted-media" allowFullScreen />
            ) : null}
            {!videoPlaying || !VIDEO_EMBED_URL ? (
              <button
                type="button"
                className={styles.playCircle}
                aria-label="Play video"
                onClick={() => {
                  if (VIDEO_EMBED_URL) setVideoPlaying(true);
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden>
                  <polygon points="6,3 20,12 6,21" />
                </svg>
              </button>
            ) : null}
          </div>
        </div>
      </section>

      <section className={`${styles.howSection} ${styles.secPad} ${rvClass("how")}`} id="how" data-waitlist-rv="how">
        <div className={styles.secInner}>
          <div className={styles.secLabel}>The Process</div>
          <div className={styles.secHeading}>Four steps. Zero guesswork.</div>
          <div className={styles.secDesc}>From a pinprick to your doorstep. Here&apos;s how precision nutrition actually works.</div>
          <div className={styles.timeline}>
            <div className={styles.tlStep}>
              <div className={styles.tlDot}>01</div>
              <h3>Test</h3>
              <p>
                A simple at-home blood panel. We read 40+ biomarkers covering vitamins, minerals, hormones, and metabolic health.
              </p>
            </div>
            <div className={styles.tlStep}>
              <div className={styles.tlDot}>02</div>
              <h3>Decode</h3>
              <p>
                Our system maps your unique deficiencies and goals into a precise formula — calibrated to what your body actually
                needs.
              </p>
            </div>
            <div className={styles.tlStep}>
              <div className={styles.tlDot}>03</div>
              <h3>Deliver</h3>
              <p>One daily sachet arrives at your door. Everything your body needs, nothing it doesn&apos;t. No bottles. No guesswork.</p>
            </div>
            <div className={styles.tlStep}>
              <div className={styles.tlDot}>04</div>
              <h3>Evolve</h3>
              <p>Retest quarterly. Your formula adapts to stress, seasons, diet shifts. Month two is smarter than month one.</p>
            </div>
          </div>
        </div>
      </section>

      <section className={`${styles.benefitsSection} ${styles.secPad} ${rvClass("benefits")}`} id="benefits" data-waitlist-rv="benefits">
        <div className={styles.secInner}>
          <div className={styles.secLabel}>Why Uveraa</div>
          <div className={styles.secHeading}>This isn&apos;t another pill brand.</div>
          <div className={styles.benGrid}>
            <div className={styles.benSticky}>
              <div className={styles.bigQuote}>
                &quot;The problem with supplements isn&apos;t that they don&apos;t work — it&apos;s that you&apos;re taking the{" "}
                <span>wrong ones.</span>&quot;
              </div>
              <p className={styles.thesisAttribution}>— The Uveraa Thesis</p>
            </div>
            <div className={styles.benItems}>
              <div className={styles.benItem}>
                <div className={styles.benIcon}>🩸</div>
                <div>
                  <h4>Blood-Data Precision</h4>
                  <p>
                    Every formula starts with your actual biomarker data. Not a lifestyle quiz, not algorithmic guesswork —
                    your blood tells us what you need.
                  </p>
                </div>
              </div>
              <div className={styles.benItem}>
                <div className={styles.benIcon}>🔄</div>
                <div>
                  <h4>Monthly Reformulation</h4>
                  <p>
                    Your body isn&apos;t static and your supplements shouldn&apos;t be. We recalibrate your formula as your markers
                    shift — seasonally, hormonally, behaviourally.
                  </p>
                </div>
              </div>
              <div className={styles.benItem}>
                <div className={styles.benIcon}>📦</div>
                <div>
                  <h4>One Sachet. Everything.</h4>
                  <p>
                    Replace the six-bottle countertop circus with a single daily pack. Precision-dosed, individually sealed,
                    impossible to forget.
                  </p>
                </div>
              </div>
              <div className={styles.benItem}>
                <div className={styles.benIcon}>🔬</div>
                <div>
                  <h4>Full Transparency</h4>
                  <p>Every ingredient. Every dose. Every reason it&apos;s there. No proprietary blends hiding behind marketing jargon.</p>
                </div>
              </div>
              <div className={styles.benItem}>
                <div className={styles.benIcon}>🇮🇳</div>
                <div>
                  <h4>Formulated for Indian Bodies</h4>
                  <p>
                    Designed around Indian dietary patterns, common deficiencies (D₃, B12, iron, omega-3), and local lifestyle
                    realities. Not a Western import with a new label.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className={`${styles.cohortSection} ${styles.secPad} ${rvClass("cohort")}`} id="join" data-waitlist-rv="cohort">
        <div className={styles.secInner}>
          <div className={styles.cohortLayout}>
            <div className={styles.cohortLeft}>
              <div className={styles.secLabel}>Founding Cohort</div>
              <div className={styles.secHeading}>Not a launch. An invitation.</div>
              <div className={styles.secDesc}>
                200 exclusive spots for those ready to upgrade and shape Uveraa with us. Early access. Early-bird pricing. A direct line
                to our team.
              </div>
              <div className={styles.cohortPerks}>
                <div className={styles.cperk}>
                  <div className={styles.cperkBullet} />
                  <p>
                    <strong>₹0 to reserve.</strong> No card. No obligation. Just priority.
                  </p>
                </div>
                <div className={styles.cperk}>
                  <div className={styles.cperkBullet} />
                  <p>
                    <strong>Blood work, on us.</strong> You get it fully refunded the moment your plan begins.
                  </p>
                </div>
                <div className={styles.cperk}>
                  <div className={styles.cperkBullet} />
                  <p>
                    Lock in an exclusive <strong>10% off</strong> your supplement protocol for the first 3 months.
                  </p>
                </div>
                <div className={styles.cperk}>
                  <div className={styles.cperkBullet} />
                  <p>
                    <strong>Direct on-call access</strong> to our dietitians and clinical team throughout your journey.*
                  </p>
                </div>
                <div className={styles.cperk}>
                  <div className={styles.cperkBullet} />
                  <p>
                    Receive a curated <strong>Uveraa Hamper</strong> with your first month&apos;s supplement kit.
                  </p>
                </div>
                <div className={styles.cperk}>
                  <div className={styles.cperkBullet} />
                  <p>
                    <strong>A direct line to the founder</strong> to influence our product roadmap.
                  </p>
                </div>
              </div>
            </div>
            <div className={styles.cohortCard}>
              <div className={styles.ccPrice}>Pay ₹0 Today</div>
              <div className={styles.ccCountdown}>
                <div className={styles.ccCdItem}>
                  <div className={styles.ccCdNum}>{cd.d}</div>
                  <div className={styles.ccCdLbl}>Days</div>
                </div>
                <div className={styles.ccCdItem}>
                  <div className={styles.ccCdNum}>{cd.h}</div>
                  <div className={styles.ccCdLbl}>Hours</div>
                </div>
                <div className={styles.ccCdItem}>
                  <div className={styles.ccCdNum}>{cd.m}</div>
                  <div className={styles.ccCdLbl}>Mins</div>
                </div>
                <div className={styles.ccCdItem}>
                  <div className={styles.ccCdNum}>{cd.s}</div>
                  <div className={styles.ccCdLbl}>Secs</div>
                </div>
              </div>
              <h3>Join the Founding Cohort</h3>
              <p className={styles.cohortCardIntro}>200 spots. April 19. First come, first served.</p>
              {isFull ? (
                <div className={styles.cohortFullBanner}>Waitlist full — 200 / 200 spots taken.</div>
              ) : (
                <button type="button" className={styles.btnFlameFull} onClick={openForm}>
                  Reserve My Spot →
                </button>
              )}
              <div className={styles.ccFine}>Cancel anytime · No payment required</div>
            </div>
          </div>
        </div>
      </section>

      <section className={`${styles.faqSection} ${styles.secPad} ${rvClass("faq")}`} id="faq" data-waitlist-rv="faq">
        <div className={`${styles.secInner} ${styles.secInnerCenter}`}>
          <div className={`${styles.secLabel} ${styles.secLabelCenter}`}>Questions</div>
          <div className={styles.secHeading}>Before you decide.</div>
        </div>
        <div className={styles.faqList}>
          {FAQ_ITEMS.map((item, i) => (
            <div key={item.q} className={`${styles.faqItem} ${faqOpen === i ? styles.faqItemOpen : ""}`}>
              <button
                type="button"
                className={styles.faqQ}
                onClick={() => setFaqOpen((cur) => (cur === i ? null : i))}
                aria-expanded={faqOpen === i}
              >
                {item.q}
                <span className={styles.faqToggle} aria-hidden />
              </button>
              <div className={styles.faqA}>
                <div className={styles.faqAInner}>{item.a}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className={`${styles.finalCta} ${rvClass("final")}`} data-waitlist-rv="final">
        <div className={styles.secInner}>
          <h2>
            Stop guessing.
            <br />
            <em>Start knowing.</em>
          </h2>
          <p>200 founding spots. April 19. ₹0 to reserve yours.</p>
          <button type="button" className={styles.btnFlame} onClick={() => scrollToId("join")}>
            Join the Founding Cohort <span className={styles.arr}>→</span>
          </button>
        </div>
      </section>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <WaitlistFooterLogo />
          <div className={styles.footerLinks}>
            <a href="#">Privacy</a>
            <a href="#">Terms</a>
            <a href="mailto:hello@uveraa.com">Contact</a>
          </div>
          <span className={styles.footerCopy}>© 2026 Uveraa. All rights reserved.</span>
        </div>
      </footer>

      {showForm && (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onClick={(e) => e.target === e.currentTarget && setShowForm(false)}
        >
          <div className={styles.modalPanel}>
            <button type="button" className={styles.modalClose} onClick={() => setShowForm(false)} aria-label="Close">
              ×
            </button>
            <h3 className={styles.modalTitle}>Join the Founding Cohort</h3>
            <p className={styles.modalSubtitle}>Quick details to reserve your spot.</p>
            {error ? <div className={styles.modalError}>{error}</div> : null}
            <form onSubmit={handleSubmit}>
              <div className={styles.modalField}>
                <label className={styles.modalLabel} htmlFor="wl-name">
                  Full Name
                </label>
                <input
                  id="wl-name"
                  className={styles.modalInput}
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Your name"
                />
              </div>
              <div className={styles.modalField}>
                <label className={styles.modalLabel} htmlFor="wl-gender">
                  Gender
                </label>
                <input id="wl-gender" type="hidden" value={form.gender} required readOnly />
                <CustomSelect
                  value={form.gender}
                  onChange={(value) => setForm({ ...form, gender: value })}
                  options={GENDER_OPTIONS}
                  placeholder="Select gender"
                  ariaLabel="Select gender"
                />
              </div>
              <div className={styles.modalField}>
                <label className={styles.modalLabel} htmlFor="wl-age">
                  Age
                </label>
                <input
                  id="wl-age"
                  className={styles.modalInput}
                  type="number"
                  required
                  min={14}
                  max={100}
                  value={form.age}
                  onChange={(e) => setForm({ ...form, age: e.target.value })}
                  placeholder="Your age"
                />
              </div>
              <div className={styles.modalField}>
                <label className={styles.modalLabel} htmlFor="wl-email">
                  Email Address
                </label>
                <input
                  id="wl-email"
                  className={styles.modalInput}
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="you@example.com"
                />
              </div>
              <div className={styles.modalField}>
                <label className={styles.modalLabel} htmlFor="wl-phone">
                  Mobile Number
                </label>
                <input
                  id="wl-phone"
                  className={styles.modalInput}
                  type="tel"
                  required
                  value={form.phoneNumber}
                  onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
                  placeholder="10-digit mobile number"
                />
              </div>
              <div className={styles.modalField}>
                <fieldset className={styles.modalMcFieldset}>
                  <legend className={styles.modalMcLegend}>WHAT RESONATES WITH YOU MOST? 👇</legend>
                  <div className={styles.modalMcGroup} role="group" aria-label="What resonates with you most">
                    {RESONANCE_OPTIONS.map((opt) => (
                      <label
                        key={opt.value}
                        className={`${styles.modalMcOption} ${form.resonance.includes(opt.value) ? styles.modalMcOptionSelected : ""}`}
                      >
                        <input
                          type="checkbox"
                          name="wl-resonance"
                          className={styles.modalMcInput}
                          value={opt.value}
                          checked={form.resonance.includes(opt.value)}
                          onChange={() => toggleResonance(opt.value)}
                        />
                        <span className={styles.modalMcLabelText}>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </div>
              {RECAPTCHA_SITE_KEY ? (
                <div className={styles.modalCaptcha}>
                  <ReCAPTCHA ref={recaptchaRef} sitekey={RECAPTCHA_SITE_KEY} />
                </div>
              ) : null}
              <button type="submit" className={`${styles.btnFlameFull} ${styles.modalSubmit}`} disabled={submitting}>
                {submitting ? "Reserving your spot..." : "Reserve My Spot"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

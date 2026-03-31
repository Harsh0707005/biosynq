"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Cormorant_Garamond } from "next/font/google";
import ReCAPTCHA from "react-google-recaptcha";
import styles from "./waitlist.module.css";

const cormorantGaramond = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-cormorant-garamond",
});

const RECAPTCHA_SITE_KEY = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY ?? "";

type FormData = {
  name: string;
  gender: string;
  age: string;
  phoneNumber: string;
  email: string;
};

export default function WaitlistPage() {
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const [isFull, setIsFull] = useState(false);
  const [form, setForm] = useState<FormData>({ name: "", gender: "", age: "", phoneNumber: "", email: "" });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const recaptchaRef = useRef<ReCAPTCHA>(null);

  useEffect(() => {
    fetch("/api/waitlist")
      .then((r) => r.json())
      .then((d) => {
        setIsFull(d.isFull);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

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
        setError(data.error);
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

  return (
    <div className={`${cormorantGaramond.variable} ${cormorantGaramond.className} ${styles.page}`}>
      <div className={styles.bgBase} aria-hidden />
      <div className={styles.grain} aria-hidden />
      <div className={styles.woodGrain} aria-hidden />
      <div className={styles.vignette} aria-hidden />

      <div className={`${styles.content} w-full`}>
        <div className="grid grid-cols-1 md:grid-cols-2 md:min-h-[min(100vh,900px)] md:items-stretch md:gap-0">
          {/* Copy: second on mobile, left column on md+ */}
          <div
            className={`${styles.leftCol} px-5 sm:px-8 md:pr-8 lg:pr-12 text-center md:max-w-3xl md:mx-auto md:w-full`}
          >
            <h1 className="text-[1.9rem] sm:text-[2.4rem] md:text-[2.9rem] lg:text-[3.2rem] font-semibold leading-[1.2] tracking-tight text-[#2d2d2d]">
              Stop guessing supplements.
              <br />
              Start with what your body needs.
            </h1>

            {/* Ornamental divider */}
            <div className={styles.dividerRow}>
              <div className={styles.dividerLine} aria-hidden />
              <svg
                className={styles.dividerFlourish}
                width="36"
                height="12"
                viewBox="0 0 36 12"
                fill="none"
                aria-hidden
              >
                <path
                  d="M18 2c-2.2 0-4 1.1-4 3.2 0 1.4 1 2.4 2.6 2.8-1.6.4-2.6 1.4-2.6 2.8 0 2.1 1.8 3.2 4 3.2s4-1.1 4-3.2c0-1.4-1-2.4-2.6-2.8 1.6-.4 2.6-1.4 2.6-2.8 0-2.1-1.8-3.2-4-3.2z"
                  stroke="currentColor"
                  strokeWidth="0.65"
                  fill="none"
                />
              </svg>
              <div className={styles.dividerLine} aria-hidden />
            </div>

            <p className="text-lg md:text-xl lg:text-2xl text-[#3d3d3d] leading-relaxed font-medium">
              Daily nutrition packs, precisely built for you —<br className="hidden sm:block" />
              and improved every month.
            </p>

            <h2 className="mt-9 text-2xl md:text-[1.75rem] lg:text-[2.1rem] font-bold text-[#2d2d2d] tracking-tight">
              Not everyone gets in early.
            </h2>

            <div className="mt-5 flex justify-center w-full px-1">
              <div className={styles.statusPillMask}>
                <div
                  className={`${styles.statusPill} px-5 py-3 sm:px-6 sm:py-3.5 rounded-full text-sm sm:text-base md:text-lg text-white/95 font-semibold tracking-wide text-center`}
                >
                  Pay ₹0 today &middot; Cancel anytime
                </div>
              </div>
            </div>

            <div className="mt-7 flex justify-center">
              {isFull ? (
                <div
                  className={`${styles.waitlistFullPill} inline-block px-8 py-4 rounded-full text-base font-semibold bg-neutral-500 text-white`}
                >
                  Waitlist Full — 200 / 200 Spots Taken
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowForm(true)}
                  className={`${styles.ctaGold} inline-flex items-center gap-3 px-9 py-3.5 rounded-full text-base md:text-lg font-semibold text-white`}
                >
                  <span className="text-lg leading-none opacity-95" aria-hidden>
                  👉🏻
                  </span>
                  Join the Founding Cohort →
                </button>
              )}
            </div>

            <p className="mt-8 text-base md:text-lg text-[#3a3a3a] leading-relaxed font-semibold text-center">
              We may introduce a reward structure for early members, but that&apos;s not why we&apos;re
              inviting you.
            </p>

            <p className="mt-4 text-base md:text-lg text-[#3a3a3a] font-bold leading-relaxed text-center">
              We&apos;re looking for honest feedback, real usage, and genuine acceptance of the system.
            </p>
          </div>

          {/* Product: below copy on mobile; right column on md+ — seam blends with left column */}
          <div className={styles.rightCol}>
            <div className={styles.productWrap}>
              <Image
                src="/uveraa-kit.png"
                alt="Uveraa Personalized Nutrition Kit — 30-day supply"
                fill
                className="object-cover object-center"
                priority
                sizes="(max-width: 768px) 100vw, 50vw"
                unoptimized
              />
            </div>
          </div>
        </div>
      </div>

      {/* Questionnaire Modal */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.5)" }}
          onClick={(e) => e.target === e.currentTarget && setShowForm(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl p-8 relative overflow-y-auto max-h-[90vh]"
            style={{ background: "#f5f1eb", boxShadow: "0 25px 60px rgba(0,0,0,0.3)" }}
          >
            <button
              onClick={() => setShowForm(false)}
              className="absolute top-4 right-4 text-2xl leading-none"
              style={{ color: "#999" }}
            >
              &times;
            </button>

            <div className="text-center">
              <h3 className="text-2xl font-semibold mb-1 text-[#2d2d2d]">
                Join the Founding Cohort
              </h3>
              <p className="mb-6 text-sm" style={{ color: "#7a7a7a" }}>
                Quick details to reserve your spot.
              </p>

              {error && (
                <div className="mb-4 px-4 py-3 rounded-lg text-sm" style={{ background: "#fef2f2", color: "#b91c1c" }}>
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Name */}
                <div>
                  <label className="block text-sm font-medium mb-1 text-center" style={{ color: "#4a4a4a" }}>
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-4 py-3 rounded-lg border text-base text-center outline-none transition-colors"
                    style={{ borderColor: "#d4cfc7", background: "#fff", color: "#2d2d2d" }}
                    placeholder="Your name"
                  />
                </div>

                {/* Gender */}
                <div>
                  <label className="block text-sm font-medium mb-1 text-center" style={{ color: "#4a4a4a" }}>
                    Gender
                  </label>
                  <select
                    required
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="w-full px-4 py-3 rounded-lg border text-base text-center outline-none transition-colors"
                    style={{ borderColor: "#d4cfc7", background: "#fff", color: form.gender ? "#2d2d2d" : "#999" }}
                  >
                    <option value="" disabled>
                      Select gender
                    </option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                {/* Age */}
                <div>
                  <label className="block text-sm font-medium mb-1 text-center" style={{ color: "#4a4a4a" }}>
                    Age <span style={{ color: "#b91c1c" }}>*</span>
                  </label>
                  <input
                    type="number"
                    required
                    min={14}
                    max={100}
                    value={form.age}
                    onChange={(e) => setForm({ ...form, age: e.target.value })}
                    className="w-full px-4 py-3 rounded-lg border text-base text-center outline-none transition-colors"
                    style={{ borderColor: "#d4cfc7", background: "#fff", color: "#2d2d2d" }}
                    placeholder="Your age"
                  />
                </div>

                {/* Email */}
                <div>
                  <label className="block text-sm font-medium mb-1 text-center" style={{ color: "#4a4a4a" }}>
                    Email Address <span style={{ color: "#b91c1c" }}>*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-4 py-3 rounded-lg border text-base text-center outline-none transition-colors"
                    style={{ borderColor: "#d4cfc7", background: "#fff", color: "#2d2d2d" }}
                    placeholder="you@example.com"
                  />
                </div>

                {/* Phone */}
                <div>
                  <label className="block text-sm font-medium mb-1 text-center" style={{ color: "#4a4a4a" }}>
                    Mobile Number <span style={{ color: "#b91c1c" }}>*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={form.phoneNumber}
                    onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
                    className="w-full px-4 py-3 rounded-lg border text-base text-center outline-none transition-colors"
                    style={{ borderColor: "#d4cfc7", background: "#fff", color: "#2d2d2d" }}
                    placeholder="10-digit mobile number"
                  />
                </div>

                {/* reCAPTCHA */}
                {RECAPTCHA_SITE_KEY && (
                  <div className="flex justify-center">
                    <ReCAPTCHA ref={recaptchaRef} sitekey={RECAPTCHA_SITE_KEY} />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className={`${styles.ctaGold} w-full py-3.5 rounded-full text-base font-semibold text-white disabled:opacity-60`}
                >
                  {submitting ? "Reserving your spot..." : "Reserve My Spot"}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { Cormorant_Garamond } from "next/font/google";
import styles from "../waitlist.module.css";

const cormorantGaramond = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-cormorant-garamond",
});

export default function ThankYouPage() {
  return (
    <div className={`${cormorantGaramond.variable} ${cormorantGaramond.className} ${styles.page}`}>
      <div className={styles.bgBase} aria-hidden />
      <div className={styles.grain} aria-hidden />
      <div className={styles.woodGrain} aria-hidden />
      <div className={styles.vignette} aria-hidden />

      <div className={`${styles.content} w-full min-h-screen flex items-center justify-center px-5`}>
        <div className="text-center max-w-lg">
          <div className="text-6xl mb-6">🎉</div>

          <h1 className="text-[2.2rem] sm:text-[2.8rem] md:text-[3.2rem] font-semibold leading-[1.2] tracking-tight text-[#2d2d2d] mb-6">
            You&apos;re in the<br />Founding Cohort.
          </h1>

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

          <p className="text-lg md:text-xl text-[#3d3d3d] leading-relaxed font-medium mb-4">
            Welcome aboard. We&apos;ll reach out soon with everything you need to know.
          </p>

          <p className="text-base md:text-lg text-[#5a5a5a] leading-relaxed">
            In the meantime, keep an eye on your inbox — your personalised nutrition journey starts here.
          </p>
        </div>
      </div>
    </div>
  );
}

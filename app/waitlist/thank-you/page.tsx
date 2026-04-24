import { Instrument_Serif, Outfit, Space_Mono } from "next/font/google";
import styles from "../waitlist.module.css";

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

export default function ThankYouPage() {
  const fontClass = `${outfit.className} ${instrumentSerif.variable} ${spaceMono.variable}`;

  return (
    <div className={`${styles.page} ${fontClass}`}>
      <div className={styles.thankYouWrap}>
        <div className={styles.thankYouCard}>
          <p className={styles.thankYouKicker}>Founding Cohort</p>
          <h1 className={styles.thankYouTitle}>Thank you for signing up with Uveraa</h1>
          <p className={styles.thankYouBody}>
            You signed up for something different, a new way to know what your body actually needs.
          </p>
          <p className={styles.thankYouBody}>
            Please check your email (maybe spam folder) and WhatsApp for further communication.
          </p>
        </div>
      </div>
    </div>
  );
}

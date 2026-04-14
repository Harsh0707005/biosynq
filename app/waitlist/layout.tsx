import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Uveraa — Nutrition That Knows You",
  description:
    "Personalized daily nutrition packs built from your blood data, not guesswork. Join the Founding Cohort — April 19.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function WaitlistLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Uveraa – Join the Founding Cohort",
  description: "Personalized daily nutrition packs, precisely built for you. Join the founding cohort of 200 early members.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function WaitlistLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

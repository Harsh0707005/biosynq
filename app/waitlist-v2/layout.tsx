import type { Metadata, Viewport } from "next";
import "./waitlist-v2.css";

export const metadata: Metadata = {
  title: "Uveraa — Your biology is the blueprint",
  description:
    "India's first blood-work-based precision nutrition. 40+ biomarkers. One daily sachet. Reformulated every month.",
  openGraph: {
    title: "Uveraa — Your biology is the blueprint",
    description: "40+ biomarkers. One daily sachet. Reformulated monthly. Reserve your founding spot — ₹0 today.",
    type: "website",
    images: [{ url: "/waitlist-v2/images/hero.jpg" }],
  },
  twitter: {
    card: "summary_large_image",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FAF7F2",
};

export default function WaitlistV2Layout({ children }: { children: React.ReactNode }) {
  return children;
}

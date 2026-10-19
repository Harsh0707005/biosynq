"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

export function MetaPixelPageView() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams?.toString() ?? "";
  const routeKey = `${pathname}${search ? `?${search}` : ""}`;
  /** Dedupes React Strict Mode double-invoke (~same route within a few ms). */
  const lastFireRef = useRef<{ key: string; t: number } | null>(null);

  useEffect(() => {
    // Quiz milestone URLs (/quiz/assessment-NN) are written by the quiz itself, which reports its own
    // PageView for them; reporting again here counted every milestone twice.
    if (/^\/quiz\/assessment-\d+/.test(pathname ?? "")) return;
    // The payment-success page reports its Purchase and nothing else. Meta's old URL rule turns a
    // PageView on this URL into a Purchase of its own, with an ID Meta invents, which is how one
    // order became five.
    if (pathname === "/plan/thank-you-spb") return;
    const now = Date.now();
    const prev = lastFireRef.current;
    if (prev && prev.key === routeKey && now - prev.t < 120) return;

    const markSent = () => {
      lastFireRef.current = { key: routeKey, t: Date.now() };
    };

    const send = () => {
      if (typeof window === "undefined" || !window.fbq) return false;
      const eventId = crypto.randomUUID();
      window.fbq("track", "PageView", {}, { eventID: eventId });
      void fetch("/api/meta/capi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventName: "PageView",
          eventId,
          eventSourceUrl: window.location.href,
        }),
      });
      markSent();
      return true;
    };

    if (send()) return;

    const interval = window.setInterval(() => {
      if (send()) window.clearInterval(interval);
    }, 50);
    const timeout = window.setTimeout(() => window.clearInterval(interval), 10_000);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
    };
  }, [routeKey, pathname]);

  return null;
}

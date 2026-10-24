import { NextRequest, NextResponse } from "next/server";
import { isDevSafeMode, logDevSafeModeBlock } from "@/lib/env/devSafeMode";

import { META_GRAPH_VERSION as GRAPH_VERSION, META_PIXEL_ID } from "@/lib/analytics/metaCapi";

/**
 * Browser-reported events only. Purchase is deliberately absent: a sale is reported by the server when
 * a payment is confirmed (lib/analytics/metaCapi.ts), never on a client's say-so, or anyone could post
 * their own conversions. PageView is absent too: Meta's Open Bridge already mirrors it server-side.
 */
const ALLOWED_BROWSER_EVENTS = new Set(["ViewContent", "InitiateCheckout", "AddPaymentInfo"]);

/**
 * The only custom_data a browser may attach. Deliberately the same short list Meta's Protected Data Mode
 * keeps, so what we send server-side matches what the pixel manages to send: anything else is dropped.
 */
function cleanCustomData(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (Array.isArray(r.content_ids)) {
    const ids = r.content_ids.filter((v): v is string => typeof v === "string" && /^[\w-]{1,64}$/.test(v)).slice(0, 10);
    if (ids.length) out.content_ids = ids;
  }
  if (typeof r.content_type === "string" && /^[\w-]{1,32}$/.test(r.content_type)) out.content_type = r.content_type;
  if (typeof r.value === "number" && Number.isFinite(r.value) && r.value >= 0 && r.value < 1_000_000) {
    out.value = Math.round(r.value * 100) / 100;
  }
  if (typeof r.currency === "string" && /^[A-Z]{3}$/.test(r.currency)) out.currency = r.currency;
  return Object.keys(out).length ? out : undefined;
}

export async function POST(req: NextRequest) {
  // Dev traffic must not show up as conversions on the live ad pixel.
  if (isDevSafeMode()) {
    logDevSafeModeBlock('meta_capi_event');
    return NextResponse.json({ ok: true, skipped: 'dev_safe_mode' });
  }
  const pixelId = META_PIXEL_ID;
  const accessToken = process.env.META_CAPI_ACCESS_TOKEN?.trim();

  if (!pixelId || !accessToken) {
    return NextResponse.json({ ok: false, error: "not_configured" }, { status: 501 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("eventName" in body) ||
    !("eventId" in body)
  ) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const { eventName, eventId, eventSourceUrl, customData } = body as {
    eventName: unknown;
    eventId: unknown;
    eventSourceUrl?: unknown;
    customData?: unknown;
  };

  if (typeof eventName !== "string" || typeof eventId !== "string") {
    return NextResponse.json({ error: "invalid_fields" }, { status: 400 });
  }
  if (!ALLOWED_BROWSER_EVENTS.has(eventName)) {
    return NextResponse.json({ error: "event_not_allowed" }, { status: 400 });
  }

  const eventTime = Math.floor(Date.now() / 1000);
  const forwardedFor = req.headers.get("x-forwarded-for");
  const clientIp = forwardedFor?.split(",")[0]?.trim();
  const userAgent = req.headers.get("user-agent") ?? "";
  // Meta's own first-party cookies, so the server copy matches the browser copy and the person.
  const fbp = req.cookies.get("_fbp")?.value;
  const fbc = req.cookies.get("_fbc")?.value;
  const cleanedCustomData = cleanCustomData(customData);

  const url = new URL(
    `https://graph.facebook.com/${GRAPH_VERSION}/${pixelId}/events`,
  );
  url.searchParams.set("access_token", accessToken);

  const res = await fetch(url.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      data: [
        {
          event_name: eventName,
          event_time: eventTime,
          event_id: eventId,
          action_source: "website",
          event_source_url:
            typeof eventSourceUrl === "string" ? eventSourceUrl : "",
          user_data: {
            ...(clientIp ? { client_ip_address: clientIp } : {}),
            ...(userAgent ? { client_user_agent: userAgent } : {}),
            ...(fbp && /^fb\.[0-9]\.\d+\.[\w.-]+$/.test(fbp) ? { fbp } : {}),
            ...(fbc && /^fb\.[0-9]\.\d+\.[\w.-]+$/.test(fbc) ? { fbc } : {}),
          },
          ...(cleanedCustomData ? { custom_data: cleanedCustomData } : {}),
        },
      ],
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    console.error("[meta/capi]", res.status, text);
    return NextResponse.json({ ok: false }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}

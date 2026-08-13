/**
 * Public tracking-page URL construction for RapidShyp + NimbusPost.
 *
 * RapidShyp: their marketing site opens `https://app.rapidshyp.com/t/{AWB}`
 * (see trackBy() in https://www.rapidshyp.com/assets/js/main.js).
 *
 * NimbusPost: create+book returns `tracking_url` / `tracking_short_url`; public
 * fallback is `https://ship.nimbuspost.com/tracking?awb={AWB}`.
 */

export const RAPIDSHYP_PUBLIC_TRACKING_BASE = 'https://app.rapidshyp.com/t/';
export const NIMBUSPOST_PUBLIC_TRACKING_PAGE = 'https://ship.nimbuspost.com/tracking';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/** RapidShyp buyer tracking page for an AWB. */
export function buildRapidShypTrackingUrl(awb: string): string {
  return `${RAPIDSHYP_PUBLIC_TRACKING_BASE}${encodeURIComponent(awb.trim())}`;
}

/** NimbusPost public tracking page for an AWB (when API did not return a URL). */
export function buildNimbusPostTrackingUrl(awb: string): string {
  return `${NIMBUSPOST_PUBLIC_TRACKING_PAGE}?awb=${encodeURIComponent(awb.trim())}`;
}

export interface OrderTrackingFields {
  trackingNumber?: string | null;
  rapidshypShipment?: unknown;
  nimbuspostShipment?: unknown;
}

/**
 * Best tracking URL for an order: prefer provider-returned links, then construct
 * from AWB using the public tracking-page patterns for each integration.
 */
export function resolveOrderTrackingUrl(order: OrderTrackingFields): string | null {
  const nimbus = asRecord(order.nimbuspostShipment);
  if (nimbus) {
    const short = nonEmptyString(nimbus.trackingShortURL);
    if (short) return short;
    const full = nonEmptyString(nimbus.trackingURL);
    if (full) return full;
    const awb = nonEmptyString(nimbus.awb) ?? nonEmptyString(order.trackingNumber);
    if (awb) return buildNimbusPostTrackingUrl(awb);
  }

  const rapid = asRecord(order.rapidshypShipment);
  if (rapid) {
    const stored = nonEmptyString(rapid.trackingURL);
    if (stored) return stored;
    const awb = nonEmptyString(rapid.awb) ?? nonEmptyString(order.trackingNumber);
    if (awb) return buildRapidShypTrackingUrl(awb);
  }

  const tn = nonEmptyString(order.trackingNumber);
  if (!tn) return null;
  // Manual AWB entry with no shipment JSON — NimbusPost AWBs commonly start with NMBP.
  if (/^NMBP/i.test(tn)) return buildNimbusPostTrackingUrl(tn);
  return buildRapidShypTrackingUrl(tn);
}

/**
 * Whether a visit or an order came from a Meta ad, and whether that is allowed to gate what we
 * report.
 *
 * Marketing asked for conversion events to be sent only for people who arrived from a Facebook
 * or Instagram ad, rather than for every purchase on the site. This module is the one place
 * that decides it, so the browser and the server can never disagree about whether a given
 * person counts.
 *
 * The signal is Meta's own click id. When someone clicks an ad, Meta appends `fbclid` to the
 * landing URL and the pixel turns it into an `_fbc` cookie that persists for ninety days. That
 * cookie is what we already send with every Purchase, so gating on it reports exactly the
 * conversions Meta can attribute to a click and nothing else.
 *
 * Two consequences worth knowing before changing anything here:
 *
 * A view-through conversion has no click id. Someone who saw the ad, did not click, and came
 * back later by typing the address is a real ad-driven sale that this gate will not report.
 *
 * It is a gate on *conversions*, not on the pixel. PageView still fires for everyone, because
 * the pixel is what writes `_fbc` in the first place — gate that and the signal this depends on
 * stops existing.
 *
 * `META_AD_ONLY_EVENTS=false` turns the gate off and restores site-wide reporting without a
 * deploy, which is the intended way to reverse this if the ad account's delivery suffers.
 */

/** Server-side switch. Defaults on, since gating is what was asked for. */
export function isAdOnlyReportingEnabled(): boolean {
    return process.env.META_AD_ONLY_EVENTS !== 'false';
}

/**
 * Client-side switch. `NEXT_PUBLIC_` because the browser has to know too, and the two must
 * agree: gating one copy of an event and not the other leaves Meta with half a pair and the
 * deduplication nothing to match.
 */
export function isAdOnlyReportingEnabledClient(): boolean {
    return process.env.NEXT_PUBLIC_META_AD_ONLY_EVENTS !== 'false';
}

/** Shape of Meta's `_fbc` value: `fb.<subdomain-index>.<timestamp>.<click-id>`. */
const FBC_PATTERN = /^fb\.[0-9]\.\d+\.[\w.-]+$/;

export function looksLikeClickId(value: unknown): boolean {
    return typeof value === 'string' && FBC_PATTERN.test(value.trim());
}

/**
 * Whether this browser carries evidence of an ad click.
 *
 * The URL is checked as well as the cookie because on the very first page of a visit the pixel
 * may not have written `_fbc` yet — the click id is in the address bar before it is in a
 * cookie, and a fast checkout can beat it.
 */
export function hasMetaAdClick(): boolean {
    if (typeof document === 'undefined') return false;

    const cookie = document.cookie.match(/(?:^|;\s*)_fbc=([^;]*)/);
    if (cookie && looksLikeClickId(decodeURIComponent(cookie[1] ?? ''))) return true;

    try {
        if (new URLSearchParams(window.location.search).get('fbclid')) return true;
    } catch {
        // Nothing to read; fall through to false.
    }
    return false;
}

/** True when a conversion event should be sent for this browser. */
export function shouldReportBrowserEvent(): boolean {
    if (!isAdOnlyReportingEnabledClient()) return true;
    return hasMetaAdClick();
}

/**
 * True when a paid order should be reported.
 *
 * Judged on the click id stored with the order at checkout, not on the request that happens to
 * be confirming the payment — a webhook from the payment gateway carries no cookies at all.
 */
export function shouldReportOrder(order: { fbc?: string | null }): boolean {
    if (!isAdOnlyReportingEnabled()) return true;
    return looksLikeClickId(order.fbc);
}

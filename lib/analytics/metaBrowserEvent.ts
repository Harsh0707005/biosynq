/**
 * One funnel event, sent twice: once by the pixel in the browser, once by our server, sharing one
 * `eventID`/`event_id` so Meta keeps a single event. The server copy is what survives ad blockers.
 *
 * Only Meta's *standard* event names are used. This dataset has event validation switched on, which
 * silently suppresses unverified custom names (our old `QuizAssessmentProgress` and `CTAClick` are both
 * on Meta's suppressed list today), and Protected Data Mode, which deletes any custom_data field outside
 * Meta's standard set. So the step a conversion is built on travels in `content_ids`, which survives both.
 */
import { shouldReportBrowserEvent } from '@/lib/analytics/adAttribution';

declare global {
    interface Window {
        fbq?: (...args: unknown[]) => void;
    }
}

/** Fields Protected Data Mode keeps. Anything else is dropped by Meta before the event is stored. */
export type MetaCustomData = {
    content_ids?: string[];
    content_type?: string;
    value?: number;
    currency?: string;
};

export function trackMetaEvent(
    eventName: 'ViewContent' | 'InitiateCheckout' | 'AddPaymentInfo',
    customData: MetaCustomData,
    options: { eventSourceUrl?: string } = {},
): void {
    if (typeof window === 'undefined') return;
    // Conversion events are reported only for people who arrived from a Meta ad. Both copies
    // are dropped together: sending one half of a deduplicated pair would leave Meta counting
    // an event we meant to suppress.
    if (!shouldReportBrowserEvent()) return;
    const eventId = crypto.randomUUID();
    window.fbq?.('track', eventName, customData, { eventID: eventId });
    void fetch('/api/meta/capi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            eventName,
            eventId,
            eventSourceUrl: options.eventSourceUrl ?? window.location.href,
            customData,
        }),
    }).catch(() => {
        // The browser copy has already gone; a failed server copy is not worth surfacing.
    });
}

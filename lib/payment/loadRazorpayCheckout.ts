/**
 * Gets the Razorpay checkout SDK, fetching it if it is not there yet.
 *
 * Both checkout screens used to drop a <Script> on the page and then assume `window.Razorpay`
 * existed by the time someone pressed pay — the plan checkout with `strategy="lazyOnload"`,
 * which waits for the browser to go idle before it even starts fetching. On a phone on mobile
 * data that idle moment can arrive well after the person has scrolled down and tapped, and the
 * button answered with "Razorpay SDK not loaded" and gave up.
 *
 * A tag on the page is still the fast path — this resolves immediately when the SDK is already
 * there. It only matters for the person who gets ahead of it, who now waits a moment instead of
 * being told to go away.
 */

export type RazorpayCtor = new (options: Record<string, unknown>) => { open: () => void };

const SRC = 'https://checkout.razorpay.com/v1/checkout.js';

/** Long enough for a bad connection, short enough that the button does not hang forever. */
const TIMEOUT_MS = 15000;

/** Shared so two taps, or a tap racing the page's own tag, never fetch it twice. */
let pending: Promise<RazorpayCtor> | null = null;

export function loadRazorpayCheckout(): Promise<RazorpayCtor> {
    if (typeof window === 'undefined') {
        return Promise.reject(new Error('Razorpay checkout can only load in the browser'));
    }
    const existing = (window as { Razorpay?: RazorpayCtor }).Razorpay;
    if (existing) return Promise.resolve(existing);
    if (pending) return pending;

    pending = new Promise<RazorpayCtor>((resolve, reject) => {
        const settle = (err?: Error) => {
            clearTimeout(timer);
            const ctor = (window as { Razorpay?: RazorpayCtor }).Razorpay;
            if (ctor) resolve(ctor);
            else {
                // Cleared so a retry is allowed to try again rather than replaying this failure.
                pending = null;
                reject(err ?? new Error('Could not load the payment window. Please try again.'));
            }
        };

        const timer = setTimeout(
            () => settle(new Error('The payment window took too long to load. Please try again.')),
            TIMEOUT_MS,
        );

        // next/script may already have put the tag on the page and still be fetching it; attach
        // to that one rather than adding a second.
        const tag =
            (document.querySelector(`script[src="${SRC}"]`) as HTMLScriptElement | null) ??
            (() => {
                const el = document.createElement('script');
                el.src = SRC;
                el.async = true;
                document.head.appendChild(el);
                return el;
            })();

        tag.addEventListener('load', () => settle());
        tag.addEventListener('error', () =>
            settle(new Error('Could not reach the payment provider. Please check your connection and try again.')),
        );
    });

    return pending;
}

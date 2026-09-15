/**
 * Razorpay credentials from env. RAZORPAY_MODE picks which pair is active.
 * Legacy: when mode is test, RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET still work if TEST_* are unset.
 */

export type RazorpayMode = 'test' | 'live';

function normalizeMode(raw: string | undefined): RazorpayMode {
    const m = (raw ?? 'test').toLowerCase().trim();
    if (m === 'live' || m === 'production') return 'live';
    return 'test';
}

export function getRazorpayMode(): RazorpayMode {
    // A dev copy must never take a real payment, even if its env was copied from prod.
    if (process.env.DEV_SAFE_MODE === 'true') return 'test';
    return normalizeMode(process.env.RAZORPAY_MODE);
}

/** Active key id and secret for the current mode, or null if not configured (mock flow). */
export function getRazorpayCredentials(): {
    keyId: string;
    keySecret: string;
    mode: RazorpayMode;
} | null {
    const mode = getRazorpayMode();

    if (mode === 'live') {
        const keyId = process.env.RAZORPAY_LIVE_KEY_ID;
        const keySecret = process.env.RAZORPAY_LIVE_KEY_SECRET;
        if (keyId && keySecret) return { keyId, keySecret, mode };
        return null;
    }

    const keyId = process.env.RAZORPAY_TEST_KEY_ID ?? process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_TEST_KEY_SECRET ?? process.env.RAZORPAY_KEY_SECRET;
    if (keyId && keySecret) return { keyId, keySecret, mode };
    return null;
}

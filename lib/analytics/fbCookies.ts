/**
 * Meta's browser cookies (`_fbp`, `_fbc`), read at checkout and saved on the order. The payment is
 * confirmed later on the server with no browser present, so this is the only chance to keep them: they
 * are what lets Meta match the server Purchase to the person who clicked the ad. Sent raw, never hashed.
 */

/** Browser only. */
export function readFbCookies(): { fbp: string | null; fbc: string | null } {
    if (typeof document === 'undefined') return { fbp: null, fbc: null };
    const get = (name: string) => {
        const m = document.cookie.match(new RegExp(`(^|;\\s*)${name}=([^;]*)`));
        return m ? decodeURIComponent(m[2]!) : null;
    };
    let fbc = get('_fbc');
    // Arrived from an ad but the cookie is not written yet: build it from the click id. fb.1.<ms>.<fbclid>
    if (!fbc) {
        const fbclid = new URLSearchParams(window.location.search).get('fbclid');
        if (fbclid) fbc = `fb.1.${Date.now()}.${fbclid}`;
    }
    return { fbp: get('_fbp'), fbc };
}

/** Server: accept only something shaped like Meta's cookie value. */
export function cleanMetaCookie(value: unknown): string | null {
    return typeof value === 'string' && /^fb\.[0-9]\.\d+\.[\w.\-]{1,200}$/.test(value.trim()) ? value.trim() : null;
}

/**
 * Turning whatever went into a phone field into the ten digits we store.
 *
 * Every mobile field on the site sits behind a fixed "+91", so what belongs in the box is ten
 * digits. People and browsers routinely put more in: Chrome autofills the saved
 * "+91 98765 43210" in full, and numbers get pasted as 0 98765 43210 or +91-98765-43210.
 *
 * Taking the first ten digits of those leaves a mangled number ("9198765432"), and taking the
 * last ten of everything silently rewrites a number someone is still typing. So a recognised
 * country or trunk prefix is stripped, and anything else is capped at ten.
 */
export function toTenDigitMobile(raw: string): string {
    const digits = (raw ?? '').replace(/\D/g, '');
    if (digits.length <= 10) return digits;

    // +91 98765 43210, 91 98765 43210
    if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
    // 0 98765 43210
    if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
    // 0091 98765 43210
    if (digits.length === 14 && digits.startsWith('0091')) return digits.slice(4);
    // 091 98765 43210
    if (digits.length === 13 && digits.startsWith('091')) return digits.slice(3);

    // Not a prefix we know: they are over-typing, so hold them to the first ten rather than
    // quietly dropping the digits they started with.
    return digits.slice(0, 10);
}

/** Ten digits starting 6-9, which is every Indian mobile. */
export function isValidIndianMobile(raw: string): boolean {
    return /^[6-9]\d{9}$/.test(toTenDigitMobile(raw));
}

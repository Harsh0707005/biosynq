/**
 * Dev safe mode.
 *
 * dev.uveraa.com runs on a copy of the production database, so it holds real customers,
 * their phone numbers and emails, and real orders. Anything that reaches outside the app
 * would reach those people or those systems: a reminder template sent from the admin panel,
 * a payment confirmation email, a courier pickup booked from ops, a report file deleted from
 * the shared S3 bucket.
 *
 * Set DEV_SAFE_MODE=true and every one of those side effects is either limited to the team
 * (WhatsApp and email go only to allowlisted recipients) or turned off (live payments,
 * courier bookings, WhatsApp template changes, Meta conversion events, S3 deletes). Reads
 * are untouched, so the site still behaves like prod.
 *
 * Unset, this module changes nothing. It is safe to ship to production as it is.
 */

import { extractDigits } from '@/lib/whatsapp/phone';

/** Team numbers allowed to receive WhatsApp on dev when DEV_ALLOWED_PHONES is not set. */
const DEFAULT_DEV_ALLOWED_PHONES = [
    '+919714881000',
    '+919753444464',
    '+917721856852',
    '+917828029856',
];

export function isDevSafeMode(): boolean {
    return process.env.DEV_SAFE_MODE === 'true';
}

function splitList(raw: string | undefined): string[] {
    return (raw ?? '')
        .split(/[,;\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
}

/** Last ten digits, so +91 98…, 9198…, and 98… all compare equal. */
function phoneKey(phone: string): string {
    const digits = extractDigits(phone) ?? '';
    return digits.slice(-10);
}

function allowedPhoneKeys(): Set<string> {
    const configured = splitList(process.env.DEV_ALLOWED_PHONES);
    const list = configured.length > 0 ? configured : DEFAULT_DEV_ALLOWED_PHONES;
    return new Set(list.map(phoneKey).filter((k) => k.length === 10));
}

/** Outside safe mode every number is allowed. */
export function isDevAllowedPhone(phone: string | null | undefined): boolean {
    if (!isDevSafeMode()) return true;
    if (!phone) return false;
    const key = phoneKey(phone);
    return key.length === 10 && allowedPhoneKeys().has(key);
}

/** Outside safe mode every address is allowed. With no DEV_ALLOWED_EMAILS, none are. */
export function isDevAllowedEmail(email: string | null | undefined): boolean {
    if (!isDevSafeMode()) return true;
    if (!email) return false;
    const allowed = new Set(splitList(process.env.DEV_ALLOWED_EMAILS).map((e) => e.toLowerCase()));
    return allowed.has(email.trim().toLowerCase());
}

export class DevSafeModeBlockedError extends Error {
    constructor(action: string) {
        super(`${action} is disabled on the dev environment (DEV_SAFE_MODE).`);
        this.name = 'DevSafeModeBlockedError';
    }
}

/** Log a blocked side effect in one recognisable format so they are easy to find. */
export function logDevSafeModeBlock(action: string, detail?: Record<string, unknown>): void {
    console.log('[dev-safe-mode] blocked', JSON.stringify({ action, ...(detail ?? {}) }));
}

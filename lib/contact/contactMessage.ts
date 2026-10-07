/** The contact form: what it accepts, and how a message is checked before anyone is emailed. */

export const CONTACT_INQUIRY_TYPES = [
    { value: 'assessment', label: 'Questions about the assessment' },
    { value: 'order', label: 'My order or blood work' },
    { value: 'plan', label: 'My plan or supplements' },
    { value: 'clinical', label: 'A clinical question' },
    { value: 'partnership', label: 'Partnership' },
    { value: 'media', label: 'Media and press' },
    { value: 'other', label: 'Something else' },
] as const;

export type ContactInquiryType = (typeof CONTACT_INQUIRY_TYPES)[number]['value'];

export type ContactMessageInput = {
    name: string;
    email: string;
    phone: string;
    inquiryType: string;
    subject: string;
    message: string;
};

export const CONTACT_LIMITS = { name: 120, email: 200, phone: 20, subject: 160, message: 4000 } as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Returns the first thing wrong with a submission, or null when it can be sent. */
export function validateContactMessage(input: Partial<ContactMessageInput>): string | null {
    const name = (input.name ?? '').trim();
    const email = (input.email ?? '').trim();
    const subject = (input.subject ?? '').trim();
    const message = (input.message ?? '').trim();
    const phone = (input.phone ?? '').trim();

    if (!name) return 'Please tell us your name.';
    if (name.length > CONTACT_LIMITS.name) return 'That name is too long.';
    if (!email) return 'Please add your email address so we can reply.';
    if (!EMAIL_PATTERN.test(email) || email.length > CONTACT_LIMITS.email) {
        return 'That email address does not look right.';
    }
    if (phone && !/^[+\d][\d\s-]{6,18}$/.test(phone)) return 'That phone number does not look right.';
    if (!CONTACT_INQUIRY_TYPES.some((t) => t.value === input.inquiryType)) {
        return 'Please choose what your message is about.';
    }
    if (!subject) return 'Please add a subject.';
    if (subject.length > CONTACT_LIMITS.subject) return 'That subject is too long.';
    if (message.length < 10) return 'Please write a little more so we can help.';
    if (message.length > CONTACT_LIMITS.message) return 'That message is too long. Please shorten it.';
    return null;
}

/**
 * A small in-memory allowance per sender, so the form cannot be used to flood the inbox.
 * It is per server process, which is enough to stop a script hammering one endpoint.
 */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map<string, number[]>();

export function isRateLimited(key: string, now = Date.now()): boolean {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= MAX_PER_WINDOW) {
        hits.set(key, recent);
        return true;
    }
    recent.push(now);
    hits.set(key, recent);
    // Keep the map from growing without bound.
    if (hits.size > 5000) {
        for (const [k, v] of hits) if (v.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
    }
    return false;
}

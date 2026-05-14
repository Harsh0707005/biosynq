/**
 * Normalize admin-entered or spreadsheet phone values for WhatsApp Cloud API.
 * Digits-only `to` field is built downstream; we keep E.164-style + prefix for clarity.
 */
export function normalizePhoneForWhatsApp(value: string): string {
    const raw = String(value ?? '').trim();
    if (!raw) return '';
    const hasPlus = raw.startsWith('+');
    const digits = raw.replace(/\D/g, '');
    if (!digits) return '';
    if (hasPlus) return `+${digits}`;
    if (digits.startsWith('91') && digits.length >= 12) return `+${digits}`;
    if (digits.length === 10) return `+91${digits}`;
    return `+${digits}`;
}

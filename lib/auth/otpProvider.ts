/**
 * Auth OTP channel switch.
 *
 * - `whatsapp` (default): send/verify via Meta WhatsApp AUTHENTICATION template
 * - `firebase`: keep the existing Firebase SMS Phone Auth path
 *
 * Server + client both read this so routes and UI stay in sync.
 * Set NEXT_PUBLIC_AUTH_OTP_PROVIDER=firebase to revert without code changes.
 */
export type AuthOtpProvider = 'whatsapp' | 'firebase';

export function getAuthOtpProvider(): AuthOtpProvider {
    const raw = (
        process.env.NEXT_PUBLIC_AUTH_OTP_PROVIDER ||
        process.env.AUTH_OTP_PROVIDER ||
        'whatsapp'
    )
        .trim()
        .toLowerCase();
    return raw === 'firebase' ? 'firebase' : 'whatsapp';
}

export function isWhatsAppOtpProvider(): boolean {
    return getAuthOtpProvider() === 'whatsapp';
}

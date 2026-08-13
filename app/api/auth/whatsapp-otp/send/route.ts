import { NextRequest, NextResponse } from 'next/server';
import { isWhatsAppOtpProvider } from '@/lib/auth/otpProvider';
import { sendWhatsAppLoginOtp } from '@/lib/whatsapp/sendLoginOtp';

/**
 * Send a login/signup OTP via WhatsApp AUTHENTICATION template.
 * Firebase SMS path remains at client → Firebase → `/api/auth/verify-otp`.
 */
export async function POST(request: NextRequest) {
    try {
        if (!isWhatsAppOtpProvider()) {
            return NextResponse.json(
                { error: 'WhatsApp OTP is disabled. Set AUTH_OTP_PROVIDER=whatsapp to enable.' },
                { status: 503 },
            );
        }

        const body = await request.json().catch(() => ({}));
        const phoneNumber = typeof body?.phoneNumber === 'string' ? body.phoneNumber : '';

        const result = await sendWhatsAppLoginOtp(phoneNumber);
        if (!result.ok) {
            return NextResponse.json(
                { error: result.error },
                { status: result.status ?? 400 },
            );
        }

        return NextResponse.json({
            success: true,
            maskedPhone: result.maskedPhone,
            purpose: result.purpose,
            expiresAt: result.expiresAt.toISOString(),
        });
    } catch (error: any) {
        console.error('[whatsapp-otp/send]', error);
        return NextResponse.json(
            { error: error?.message || 'Failed to send OTP' },
            { status: 500 },
        );
    }
}

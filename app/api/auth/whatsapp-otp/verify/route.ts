import { NextRequest, NextResponse } from 'next/server';
import { isWhatsAppOtpProvider } from '@/lib/auth/otpProvider';
import { completePhoneLogin } from '@/lib/auth/completePhoneLogin';
import { verifyOtpForPhone } from '@/lib/whatsapp/otp';
import { normalizePhoneToE164 } from '@/lib/whatsapp/phone';

/**
 * Verify a WhatsApp login OTP and create a session cookie.
 * Keeps Firebase `/api/auth/verify-otp` intact for SMS fallback.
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
        const rawPhone = typeof body?.phoneNumber === 'string' ? body.phoneNumber : '';
        const code = typeof body?.code === 'string' ? body.code.trim() : '';

        const phoneNumber = normalizePhoneToE164(rawPhone);
        if (!phoneNumber) {
            return NextResponse.json({ error: 'Invalid phone number' }, { status: 400 });
        }
        if (!/^\d{6}$/.test(code)) {
            return NextResponse.json({ error: 'Enter the 6-digit OTP' }, { status: 400 });
        }

        const verified = await verifyOtpForPhone({ phoneNumber, code });
        if (!verified.valid) {
            return NextResponse.json(
                { error: verified.message },
                { status: verified.reason === 'locked' ? 429 : 400 },
            );
        }

        try {
            const { user, token } = await completePhoneLogin({
                phoneNumber,
                name: body?.name,
                age: body?.age,
                gender: body?.gender,
                city: body?.city,
                primaryGoal: body?.primaryGoal,
                goals: body?.goals,
            });

            const response = NextResponse.json({ success: true, user });
            response.cookies.set('session_token', token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'lax',
                maxAge: 60 * 60 * 24 * 30,
                path: '/',
            });
            return response;
        } catch (err: any) {
            const status = typeof err?.status === 'number' ? err.status : 500;
            return NextResponse.json(
                { error: err?.message || 'Failed to create session' },
                { status },
            );
        }
    } catch (error: any) {
        console.error('[whatsapp-otp/verify]', error);
        return NextResponse.json(
            { error: error?.message || 'Failed to verify OTP' },
            { status: 500 },
        );
    }
}

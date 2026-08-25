import { NextRequest, NextResponse } from 'next/server';
import { isWhatsAppOtpProvider } from '@/lib/auth/otpProvider';
import { getSession } from '@/lib/session';
import { sendWhatsAppPhoneChangeOtp } from '@/lib/whatsapp/sendPhoneChangeOtp';

export async function POST(request: NextRequest) {
    try {
        if (!isWhatsAppOtpProvider()) {
            return NextResponse.json(
                { error: 'WhatsApp OTP is disabled. Set AUTH_OTP_PROVIDER=whatsapp to enable.' },
                { status: 503 },
            );
        }

        const session = await getSession();
        if (!session?.user) {
            return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
        }

        const body = await request.json().catch(() => ({}));
        const phoneNumber = typeof body?.phoneNumber === 'string' ? body.phoneNumber : '';

        const result = await sendWhatsAppPhoneChangeOtp(phoneNumber, session.user.id);
        if (!result.ok) {
            return NextResponse.json(
                { error: result.error },
                { status: result.status ?? 400 },
            );
        }

        return NextResponse.json({
            success: true,
            maskedPhone: result.maskedPhone,
            expiresAt: result.expiresAt.toISOString(),
        });
    } catch (error: any) {
        console.error('[phone-change/send]', error);
        return NextResponse.json(
            { error: error?.message || 'Failed to send OTP' },
            { status: 500 },
        );
    }
}

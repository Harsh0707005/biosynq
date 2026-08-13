import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';
import { isWhatsAppOtpProvider } from '@/lib/auth/otpProvider';
import { verifyOtpForPhone } from '@/lib/whatsapp/otp';
import { normalizePhoneToE164 } from '@/lib/whatsapp/phone';

/**
 * After WhatsApp OTP succeeds, mark the current session user's phone as verified
 * (report unlock / quiz complete flow). Does not require Firebase UID.
 */
export async function POST(request: NextRequest) {
    try {
        if (!isWhatsAppOtpProvider()) {
            return NextResponse.json(
                { error: 'WhatsApp OTP is disabled.' },
                { status: 503 },
            );
        }

        const session = await getSession();
        if (!session?.user) {
            return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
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

        const currentUserId = session.user.id;

        if (phoneNumber !== session.user.phoneNumber) {
            const phoneOwner = await prisma.user.findUnique({
                where: { phoneNumber },
                select: { id: true },
            });
            if (phoneOwner && phoneOwner.id !== currentUserId) {
                return NextResponse.json(
                    { error: 'This number is already registered to another account.' },
                    { status: 409 },
                );
            }
        }

        const user = await prisma.user.update({
            where: { id: currentUserId },
            data: {
                phoneNumber,
                whatsappNumber: phoneNumber,
            },
            select: {
                id: true,
                phoneNumber: true,
                name: true,
                age: true,
                gender: true,
                hasCompletedOnboarding: true,
                hasCompletedQuiz: true,
            },
        });

        return NextResponse.json({
            success: true,
            user: {
                ...user,
                phoneVerified: true,
            },
        });
    } catch (error: any) {
        console.error('[whatsapp-otp/unlock-report]', error);
        return NextResponse.json(
            { error: error?.message || 'Internal server error' },
            { status: 500 },
        );
    }
}

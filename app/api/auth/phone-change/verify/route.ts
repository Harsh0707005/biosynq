import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { isWhatsAppOtpProvider } from '@/lib/auth/otpProvider';
import { getSession } from '@/lib/session';
import { verifyOtpForPhone } from '@/lib/whatsapp/otp';
import { normalizePhoneToE164 } from '@/lib/whatsapp/phone';
import { prisma } from '@/lib/prisma/db';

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
        const rawPhone = typeof body?.phoneNumber === 'string' ? body.phoneNumber : '';
        const code = typeof body?.code === 'string' ? body.code.trim() : '';

        const phoneNumber = normalizePhoneToE164(rawPhone);
        if (!phoneNumber) {
            return NextResponse.json({ error: 'Invalid phone number' }, { status: 400 });
        }
        if (!/^\d{6}$/.test(code)) {
            return NextResponse.json({ error: 'Enter the 6-digit OTP' }, { status: 400 });
        }

        const verified = await verifyOtpForPhone({
            phoneNumber,
            code,
            purposes: ['phone_change'],
        });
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
                    { error: 'This phone number is already registered.' },
                    { status: 409 },
                );
            }
        }

        try {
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

            return NextResponse.json({ success: true, user });
        } catch (err) {
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
                return NextResponse.json(
                    { error: 'This phone number is already registered.' },
                    { status: 409 },
                );
            }
            throw err;
        }
    } catch (error: any) {
        console.error('[phone-change/verify]', error);
        return NextResponse.json(
            { error: error?.message || 'Failed to verify OTP' },
            { status: 500 },
        );
    }
}

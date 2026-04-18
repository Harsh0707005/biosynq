import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createSession } from '@/lib/session';

/**
 * Log in without Firebase OTP (automation / local testing).
 * Requires OTP 000000 and phone ending in 9999999999.
 */
export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const phoneRaw = typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : '';
        const otp = typeof body.otp === 'string' ? body.otp.trim() : '';
        const name = typeof body.name === 'string' ? body.name.trim() : 'Seed User';

        if (otp !== '000000') {
            return NextResponse.json({ error: 'Invalid OTP' }, { status: 401 });
        }

        const digits = phoneRaw.replace(/\D/g, '');
        if (!digits.endsWith('9999999999') || digits.length < 10) {
            return NextResponse.json(
                { error: 'Dev login only allowed for phone ending in 9999999999' },
                { status: 403 },
            );
        }

        const phoneNumber = phoneRaw.startsWith('+') ? `+${digits}` : `+91${digits.slice(-10)}`;

        const firebaseUid = `dev_seed_${digits.slice(-10)}`;

        let user = await prisma.user.findUnique({ where: { phoneNumber } });
        if (!user) {
            user = await prisma.user.create({
                data: {
                    phoneNumber,
                    firebaseUid,
                    name: name || 'Seed User',
                    age: 30,
                    gender: 'Male',
                    hasCompletedOnboarding: false,
                },
            });
        } else if (!user.firebaseUid) {
            user = await prisma.user.update({
                where: { id: user.id },
                data: { firebaseUid: user.firebaseUid ?? firebaseUid },
            });
        }

        const { token } = await createSession(user.id);

        const response = NextResponse.json({
            success: true,
            token,
            user: {
                id: user.id,
                phoneNumber: user.phoneNumber,
                name: user.name,
                age: user.age,
                gender: user.gender,
                hasCompletedOnboarding: user.hasCompletedOnboarding,
                hasCompletedQuiz: user.hasCompletedQuiz,
            },
        });

        response.cookies.set('session_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 30,
            path: '/',
        });

        return response;
    } catch (e) {
        console.error('dev-login:', e);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

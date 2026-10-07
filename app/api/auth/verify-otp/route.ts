import { purgeInapplicableAnswers } from '@/lib/quiz/purgeInapplicableAnswers';
import { NextRequest, NextResponse } from 'next/server';
import { completePhoneLogin } from '@/lib/auth/completePhoneLogin';

/**
 * Firebase SMS OTP completion path — client verifies with Firebase first, then
 * posts firebaseUid + phone here to create the app session.
 * WhatsApp OTP uses `/api/auth/whatsapp-otp/verify` instead.
 */
export async function POST(request: NextRequest) {
    try {
        const body = await request.json();
        const { firebaseUid, phoneNumber } = body;

        if (!phoneNumber) {
            return NextResponse.json(
                { error: 'Phone number is required' },
                { status: 400 },
            );
        }

        const { user, token } = await completePhoneLogin({
            phoneNumber,
            firebaseUid,
            name: body?.name,
            age: body?.age,
            gender: body?.gender,
            city: body?.city,
            primaryGoal: body?.primaryGoal,
            goals: body?.goals,
        });

        // A different gender than before means the other gender's saved answers no longer apply.
        const givenGender = typeof body?.gender === 'string' ? body.gender.trim() : '';
        if (givenGender && user?.id) await purgeInapplicableAnswers(user.id, givenGender);

        const response = NextResponse.json({ success: true, user });
        response.cookies.set('session_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 30,
            path: '/',
        });
        return response;
    } catch (error: any) {
        console.error('Error in verify-otp:', error);
        const status = typeof error?.status === 'number' ? error.status : 500;
        return NextResponse.json(
            { error: error.message || 'Internal server error' },
            { status },
        );
    }
}

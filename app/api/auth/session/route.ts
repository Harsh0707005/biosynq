import { NextRequest, NextResponse } from 'next/server';
import { validateSession } from '@/lib/session';

export async function GET(request: NextRequest) {
    try {
        const sessionToken = request.cookies.get('session_token')?.value;

        if (!sessionToken) {
            return NextResponse.json({ user: null }, { status: 200 });
        }

        const session = await validateSession(sessionToken);

        if (!session) {
            return NextResponse.json({ user: null }, { status: 200 });
        }

        return NextResponse.json({
            user: {
                id: session.user.id,
                phoneNumber: session.user.phoneNumber,
                name: session.user.name,
                age: session.user.age,
                gender: session.user.gender,
                hasCompletedOnboarding: session.user.hasCompletedOnboarding,
                hasCompletedQuiz: session.user.hasCompletedQuiz,
                hasCompletedQuizPart1: session.user.hasCompletedQuizPart1,
                hasCompletedQuizPart2: session.user.hasCompletedQuizPart2,
                phoneVerified: true,
            },
        });
    } catch (error: any) {
        console.error('Error in session:', error);
        return NextResponse.json(
            { error: error.message || 'Internal server error' },
            { status: 500 }
        );
    }
}

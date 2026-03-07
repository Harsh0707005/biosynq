import { NextRequest, NextResponse } from 'next/server';
import { validateSession } from '@/lib/session';
import { completeOnboardingWithResponses } from '@/lib/onboarding/service';

export async function POST(request: NextRequest) {
    try {
        // Validate session
        const sessionToken = request.cookies.get('session_token')?.value;

        if (!sessionToken) {
            return NextResponse.json(
                { error: 'Unauthorized' },
                { status: 401 }
            );
        }

        const session = await validateSession(sessionToken);

        if (!session) {
            return NextResponse.json(
                { error: 'Invalid session' },
                { status: 401 }
            );
        }

        // Get responses from request body
        const { responses } = await request.json();

        if (!responses || typeof responses !== 'object') {
            return NextResponse.json(
                { error: 'Invalid responses format' },
                { status: 400 }
            );
        }

        const onboarding = await completeOnboardingWithResponses(session.userId, responses);
        if (!onboarding.success) {
            return NextResponse.json(
                {
                    error: 'Invalid onboarding responses',
                    details: onboarding.errors,
                },
                { status: 400 }
            );
        }

        return NextResponse.json({
            success: true,
            message: 'Onboarding completed successfully',
        });
    } catch (error: unknown) {
        console.error('Error completing onboarding:', error);
        const message = error instanceof Error ? error.message : 'Internal server error';
        return NextResponse.json(
            { error: message },
            { status: 500 }
        );
    }
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { validateSession } from '@/lib/session';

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

        // Save questionnaire responses
        await prisma.questionnaireResponse.create({
            data: {
                userId: session.userId,
                responses: responses,
            },
        });

        // Update user's onboarding status
        await prisma.user.update({
            where: { id: session.userId },
            data: { hasCompletedOnboarding: true },
        });

        return NextResponse.json({
            success: true,
            message: 'Onboarding completed successfully',
        });
    } catch (error: any) {
        console.error('Error completing onboarding:', error);
        return NextResponse.json(
            { error: error.message || 'Internal server error' },
            { status: 500 }
        );
    }
}

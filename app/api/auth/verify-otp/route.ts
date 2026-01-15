import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createSession } from '@/lib/session';

export async function POST(request: NextRequest) {
    try {
        const { firebaseUid, phoneNumber, name } = await request.json();

        if (!firebaseUid || !phoneNumber) {
            return NextResponse.json(
                { error: 'Firebase UID and phone number are required' },
                { status: 400 }
            );
        }

        // Find or create user
        let user = await prisma.user.findUnique({
            where: { phoneNumber },
        });

        if (!user) {
            // Create new user - name is required
            if (!name || !name.trim()) {
                return NextResponse.json(
                    { error: 'Name is required for new users' },
                    { status: 400 }
                );
            }

            user = await prisma.user.create({
                data: {
                    phoneNumber,
                    firebaseUid,
                    name: name.trim(),
                    hasCompletedOnboarding: false,
                },
            });
        } else {
            // User already exists - update name if provided (for quiz completion flow)
            if (name && name.trim() && name.trim() !== user.name) {
                user = await prisma.user.update({
                    where: { id: user.id },
                    data: { 
                        firebaseUid: user.firebaseUid || firebaseUid,
                        name: name.trim(), // Update name from quiz
                    },
                });
            } else if (!user.firebaseUid) {
                // Update Firebase UID if missing
                user = await prisma.user.update({
                    where: { id: user.id },
                    data: { firebaseUid },
                });
            }
        }

        // Create session
        const { session, token } = await createSession(user.id);

        // Set session cookie
        const response = NextResponse.json({
            success: true,
            user: {
                id: user.id,
                phoneNumber: user.phoneNumber,
                name: user.name,
                hasCompletedOnboarding: user.hasCompletedOnboarding,
                hasCompletedQuiz: user.hasCompletedQuiz,
            },
        });

        response.cookies.set('session_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 30, // 30 days
            path: '/',
        });

        return response;
    } catch (error: any) {
        console.error('Error in verify-otp:', error);
        return NextResponse.json(
            { error: error.message || 'Internal server error' },
            { status: 500 }
        );
    }
}

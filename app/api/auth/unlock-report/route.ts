import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

function normalizeToE164(phoneNumber: string): string | null {
    const digits = phoneNumber.replace(/\D/g, '');
    if (digits.length === 10) return `+91${digits}`;
    if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
    if (phoneNumber.startsWith('+') && digits.length >= 10) return `+${digits}`;
    return null;
}

export async function POST(request: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.user) {
            return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
        }

        const { firebaseUid, phoneNumber } = await request.json();

        if (!firebaseUid || typeof firebaseUid !== 'string') {
            return NextResponse.json({ error: 'firebaseUid is required' }, { status: 400 });
        }

        if (!phoneNumber || typeof phoneNumber !== 'string') {
            return NextResponse.json({ error: 'Phone number is required' }, { status: 400 });
        }

        const normalizedPhone = normalizeToE164(phoneNumber);
        if (!normalizedPhone) {
            return NextResponse.json({ error: 'Invalid phone number' }, { status: 400 });
        }

        const currentUserId = session.user.id;

        if (normalizedPhone !== session.user.phoneNumber) {
            const phoneOwner = await prisma.user.findUnique({
                where: { phoneNumber: normalizedPhone },
                select: { id: true },
            });
            if (phoneOwner && phoneOwner.id !== currentUserId) {
                return NextResponse.json(
                    { error: 'This number is already registered to another account.' },
                    { status: 409 },
                );
            }
        }

        const firebaseOwner = await prisma.user.findUnique({
            where: { firebaseUid },
            select: { id: true },
        });
        if (firebaseOwner && firebaseOwner.id !== currentUserId) {
            await prisma.user.update({
                where: { id: firebaseOwner.id },
                data: { firebaseUid: null },
            });
        }

        const user = await prisma.user.update({
            where: { id: currentUserId },
            data: {
                firebaseUid,
                phoneNumber: normalizedPhone,
                whatsappNumber: normalizedPhone,
            },
            select: {
                id: true,
                phoneNumber: true,
                name: true,
                age: true,
                gender: true,
                hasCompletedOnboarding: true,
                hasCompletedQuiz: true,
                firebaseUid: true,
            },
        });

        return NextResponse.json({
            success: true,
            user: {
                id: user.id,
                phoneNumber: user.phoneNumber,
                name: user.name,
                age: user.age,
                gender: user.gender,
                hasCompletedOnboarding: user.hasCompletedOnboarding,
                hasCompletedQuiz: user.hasCompletedQuiz,
                phoneVerified: Boolean(user.firebaseUid),
            },
        });
    } catch (error: any) {
        console.error('Error in unlock-report:', error);
        return NextResponse.json(
            { error: error.message || 'Internal server error' },
            { status: 500 },
        );
    }
}

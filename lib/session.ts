import { prisma } from './prisma/db';
import { randomBytes } from 'crypto';
import bcrypt from 'bcryptjs';

// Generate a secure session token
export const generateSessionToken = (): string => {
    return randomBytes(32).toString('hex');
};

// Hash session token
export const hashToken = async (token: string): Promise<string> => {
    return await bcrypt.hash(token, 10);
};

// Create a new session for a user
export const createSession = async (userId: string) => {
    const token = generateSessionToken();
    const hashedToken = await hashToken(token);

    // Session expires in 30 days
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30);

    const session = await prisma.session.create({
        data: {
            userId,
            token: hashedToken,
            expiresAt,
        },
    });

    return { session, token }; // Return both session and unhashed token
};

// Validate session token
export const validateSession = async (token: string) => {
    const sessions = await prisma.session.findMany({
        where: {
            expiresAt: {
                gt: new Date(), // Not expired
            },
        },
        include: {
            user: {
                select: {
                    id: true,
                    phoneNumber: true,
                    name: true,
                    age: true,
                    gender: true,
                    hasCompletedOnboarding: true,
                    hasCompletedQuiz: true,
                },
            },
        },
    });

    // Check each session to find matching token
    for (const session of sessions) {
        const isValid = await bcrypt.compare(token, session.token);
        if (isValid) {
            return session;
        }
    }

    return null;
};

// Delete session (logout)
export const deleteSession = async (token: string) => {
    const sessions = await prisma.session.findMany();

    for (const session of sessions) {
        const isMatch = await bcrypt.compare(token, session.token);
        if (isMatch) {
            await prisma.session.delete({
                where: { id: session.id },
            });
            return true;
        }
    }

    return false;
};

// Clean up expired sessions
export const cleanupExpiredSessions = async () => {
    await prisma.session.deleteMany({
        where: {
            expiresAt: {
                lt: new Date(),
            },
        },
    });
};

// Get current session from cookies
export const getSession = async () => {
    const { cookies } = await import('next/headers');
    const cookieStore = await cookies();
    const token = cookieStore.get('session_token')?.value;

    if (!token) return null;

    try {
        const session = await validateSession(token);
        return session;
    } catch (error) {
        return null;
    }
};

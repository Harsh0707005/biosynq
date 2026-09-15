import { prisma } from './prisma/db';
import { randomBytes, createHash } from 'crypto';
import bcrypt from 'bcryptjs';

export const generateSessionToken = (): string => {
    return randomBytes(32).toString('hex');
};

// Session tokens are random secrets, not passwords — SHA-256 is correct here (fast, deterministic lookup).
// bcrypt is intentionally slow and is the wrong primitive for tokens.
const sha256 = (token: string): string =>
    createHash('sha256').update(token).digest('hex');

const SESSION_USER_SELECT = {
    id: true,
    phoneNumber: true,
    firebaseUid: true,
    name: true,
    age: true,
    gender: true,
    hasCompletedOnboarding: true,
    hasCompletedQuiz: true,
    hasCompletedQuizPart1: true,
    hasCompletedQuizPart2: true,
} as const;

export const createSession = async (userId: string) => {
    const token = generateSessionToken();
    const hashedToken = sha256(token);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30);

    const session = await prisma.session.create({
        data: { userId, token: hashedToken, expiresAt },
    });

    return { session, token };
};

export const validateSession = async (token: string) => {
    const sha256Hash = sha256(token);

    // Fast path: O(1) SHA-256 lookup. All new sessions land here.
    const fast = await prisma.session.findFirst({
        where: { token: sha256Hash, expiresAt: { gt: new Date() } },
        include: { user: { select: SESSION_USER_SELECT } },
    });
    if (fast) return fast;

    // Slow path: legacy sessions created before this change were stored as bcrypt hashes.
    // This loop runs once per affected session then upgrades it to SHA-256.
    const sessions = await prisma.session.findMany({
        where: { expiresAt: { gt: new Date() } },
        include: { user: { select: SESSION_USER_SELECT } },
    });

    for (const session of sessions) {
        try {
            const isValid = await bcrypt.compare(token, session.token);
            if (isValid) {
                // Upgrade in-place so future requests hit the fast path.
                await prisma.session.update({
                    where: { id: session.id },
                    data: { token: sha256Hash },
                });
                return session;
            }
        } catch {
            // token is not a bcrypt hash
        }
    }
    return null;
};

export const deleteSession = async (token: string) => {
    const sha256Hash = sha256(token);

    const deleted = await prisma.session.deleteMany({ where: { token: sha256Hash } });
    if (deleted.count > 0) return true;

    // Legacy fallback: bcrypt-stored sessions
    const sessions = await prisma.session.findMany();
    for (const session of sessions) {
        const isMatch = await bcrypt.compare(token, session.token);
        if (isMatch) {
            await prisma.session.delete({ where: { id: session.id } });
            return true;
        }
    }
    return false;
};

export const cleanupExpiredSessions = async () => {
    await prisma.session.deleteMany({
        where: { expiresAt: { lt: new Date() } },
    });
};

export const getSession = async () => {
    const { cookies } = await import('next/headers');
    const cookieStore = await cookies();
    const token = cookieStore.get('session_token')?.value;
    if (!token) return null;
    try {
        return await validateSession(token);
    } catch {
        return null;
    }
};

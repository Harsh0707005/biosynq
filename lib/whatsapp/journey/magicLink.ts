import { randomBytes } from 'crypto';
import { prisma } from '@/lib/prisma/db';
import { buildPhoneCandidates } from '@/lib/whatsapp/phone';

const TOKEN_EXPIRY_HOURS = 48;

/** Generates a one-time magic-link token for the given phone number. Invalidates any prior unused token for the same phone. */
export async function generateMagicLink(phoneNumber: string, conversationId: string): Promise<string> {
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + TOKEN_EXPIRY_HOURS * 60 * 60 * 1000);

    // Invalidate any existing unused tokens for this phone so old links don't stay alive.
    await prisma.whatsAppMagicLink.updateMany({
        where: { phoneNumber, usedAt: null },
        data: { expiresAt: new Date(0) }, // expire immediately
    });

    await prisma.whatsAppMagicLink.create({ data: { token, phoneNumber, conversationId, expiresAt } });

    return token;
}

export type MagicLinkResult =
    | { ok: true; userId: string; isNewUser: boolean }
    | { ok: false; reason: 'not_found' | 'expired' | 'used' | 'no_user' };

/** Validates a magic-link token, marks it used, and returns the userId to log in. */
export async function consumeMagicLink(token: string): Promise<MagicLinkResult> {
    const link = await prisma.whatsAppMagicLink.findUnique({ where: { token } });
    if (!link) return { ok: false, reason: 'not_found' };
    if (link.usedAt) return { ok: false, reason: 'used' };
    if (link.expiresAt < new Date()) return { ok: false, reason: 'expired' };

    // Find or create the User record for this phone.
    const candidates = buildPhoneCandidates(link.phoneNumber);
    let user = candidates.length
        ? await prisma.user.findFirst({ where: { OR: [{ phoneNumber: { in: candidates } }, { whatsappNumber: { in: candidates } }] }, select: { id: true } })
        : null;

    let isNewUser = false;
    if (!user) {
        // Lead exists in WaitlistUser but not yet in User (hasn't signed up via OTP).
        // Auto-create a User so they can start the questionnaire immediately.
        const waitlistUser = await prisma.waitlistUser.findFirst({
            where: { phoneNumber: { in: candidates } },
            select: { name: true, phoneNumber: true },
        });
        const phone = waitlistUser?.phoneNumber ?? link.phoneNumber;
        user = await prisma.user.create({
            data: { phoneNumber: phone, whatsappNumber: phone, name: waitlistUser?.name ?? '', hasCompletedOnboarding: false },
            select: { id: true },
        });
        isNewUser = true;
    }

    await prisma.whatsAppMagicLink.update({ where: { token }, data: { usedAt: new Date() } });

    return { ok: true, userId: user.id, isNewUser };
}

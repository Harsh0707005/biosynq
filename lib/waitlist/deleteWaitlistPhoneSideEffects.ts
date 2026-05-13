import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { buildPhoneCandidates } from '@/lib/whatsapp/phone';

export type WaitlistPhoneSideEffectCounts = {
    whatsAppConversations: number;
    authOtps: number;
};

/**
 * Removes WhatsApp thread + message rows and OTP rows tied to this phone so
 * deleting a waitlist user does not leave orphan founding/auth data.
 * Pass a transaction client to run inside an outer `prisma.$transaction`.
 */
export async function deleteWaitlistPhoneSideEffectsTx(
    tx: Prisma.TransactionClient,
    phoneNumber: string
): Promise<WaitlistPhoneSideEffectCounts> {
    const candidates = buildPhoneCandidates(phoneNumber);
    if (candidates.length === 0) {
        return { whatsAppConversations: 0, authOtps: 0 };
    }

    const [conv, otp] = await Promise.all([
        tx.whatsAppConversation.deleteMany({
            where: { waPhoneNumber: { in: candidates } },
        }),
        tx.authOtp.deleteMany({
            where: { phoneNumber: { in: candidates } },
        }),
    ]);

    return {
        whatsAppConversations: conv.count,
        authOtps: otp.count,
    };
}

export async function deleteWaitlistPhoneSideEffects(phoneNumber: string): Promise<WaitlistPhoneSideEffectCounts> {
    return prisma.$transaction((tx) => deleteWaitlistPhoneSideEffectsTx(tx, phoneNumber));
}

import { prisma } from '@/lib/prisma/db';

type UserRow = Awaited<ReturnType<typeof prisma.user.findUnique>>;

/**
 * Resolve a User by either primary phoneNumber or whatsappNumber (alternate login phone).
 * Prefer an exact phoneNumber match when both somehow match different rows.
 */
export async function findUserByAnyPhone(phoneNumber: string): Promise<UserRow>;
export async function findUserByAnyPhone<T extends Record<string, boolean>>(
    phoneNumber: string,
    select: T,
): Promise<Awaited<ReturnType<typeof prisma.user.findFirst<{ select: T }>>> | null>;
export async function findUserByAnyPhone(phoneNumber: string, select?: Record<string, boolean>) {
    if (select) {
        const byPrimary = await prisma.user.findUnique({
            where: { phoneNumber },
            select,
        });
        if (byPrimary) return byPrimary;
        return prisma.user.findFirst({
            where: { whatsappNumber: phoneNumber },
            select,
        });
    }

    const byPrimary = await prisma.user.findUnique({ where: { phoneNumber } });
    if (byPrimary) return byPrimary;
    return prisma.user.findFirst({ where: { whatsappNumber: phoneNumber } });
}

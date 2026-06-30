import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';

const PATIENT_ID_PREFIX = 'UV-2026-';

/** Assign sequential UV-2026-#### on first sticker/box download; reuse if already set. */
export async function ensureUvPatientId(userId: string): Promise<string> {
    const existing = await prisma.user.findUnique({
        where: { id: userId },
        select: { uvPatientId: true },
    });
    if (existing?.uvPatientId) return existing.uvPatientId;

    // Retry up to 5 times to handle concurrent allocations hitting the unique constraint.
    for (let attempt = 0; attempt < 5; attempt++) {
        try {
            const result = await prisma.$transaction(async (tx) => {
                const user = await tx.user.findUnique({
                    where: { id: userId },
                    select: { uvPatientId: true },
                });
                if (user?.uvPatientId) return user.uvPatientId;

                // Use MAX existing ID rather than COUNT to avoid collisions when gaps exist.
                const maxUser = await tx.user.findFirst({
                    where: { uvPatientId: { startsWith: PATIENT_ID_PREFIX } },
                    orderBy: { uvPatientId: 'desc' },
                    select: { uvPatientId: true },
                });
                const maxNum = maxUser?.uvPatientId
                    ? parseInt(maxUser.uvPatientId.slice(PATIENT_ID_PREFIX.length), 10) || 0
                    : 0;
                const nextId = `${PATIENT_ID_PREFIX}${String(maxNum + 1).padStart(4, '0')}`;

                await tx.user.update({
                    where: { id: userId },
                    data: { uvPatientId: nextId },
                });
                return nextId;
            });
            return result;
        } catch (err) {
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
                // Two concurrent requests generated the same sequential ID.
                // Check if our user got one assigned in the race.
                const check = await prisma.user.findUnique({
                    where: { id: userId },
                    select: { uvPatientId: true },
                });
                if (check?.uvPatientId) return check.uvPatientId;
                // A different user got our ID — retry with a fresh count.
                continue;
            }
            throw err;
        }
    }

    throw new Error('Failed to allocate patient ID after 5 retries');
}

export function formatUvPatientIdForFilename(uvPatientId: string): string {
    return uvPatientId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

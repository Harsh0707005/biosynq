import { prisma } from '@/lib/prisma/db';

const PATIENT_ID_PREFIX = 'UV-2026-';

/** Assign sequential UV-2026-#### on first paid kit; reuse if user already has one. */
export async function ensureUvPatientId(userId: string): Promise<string> {
    const existing = await prisma.user.findUnique({
        where: { id: userId },
        select: { uvPatientId: true },
    });
    if (existing?.uvPatientId) return existing.uvPatientId;

    const updated = await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
            where: { id: userId },
            select: { uvPatientId: true },
        });
        if (user?.uvPatientId) return user.uvPatientId;

        const count = await tx.user.count({
            where: { uvPatientId: { not: null } },
        });
        const nextId = `${PATIENT_ID_PREFIX}${String(count + 1).padStart(4, '0')}`;

        await tx.user.update({
            where: { id: userId },
            data: { uvPatientId: nextId },
        });
        return nextId;
    });

    return updated;
}

export function formatUvPatientIdForFilename(uvPatientId: string): string {
    return uvPatientId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

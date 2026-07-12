import { prisma } from '@/lib/prisma/db';

export interface ThyrocareAddress {
    mainAddress: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
    /** Raw combined address string — used when the discrete parts aren't available (e.g. WhatsApp bookings). */
    fullAddress: string | null;
}

/** Most recent Thyrocare home-collection booking address per user, if any. */
export async function getLatestThyrocareAddresses(
    userIds: string[],
): Promise<Map<string, ThyrocareAddress>> {
    const map = new Map<string, ThyrocareAddress>();
    if (userIds.length === 0) return map;

    const rows = await prisma.bloodReport.findMany({
        where: { userId: { in: userIds }, reportType: 'thyrocare' },
        orderBy: { createdAt: 'desc' },
        select: {
            userId: true,
            collectionAddress: true,
            collectionMainAddress: true,
            collectionCity: true,
            collectionState: true,
            collectionPincode: true,
        },
    });

    for (const r of rows) {
        if (map.has(r.userId)) continue; // rows ordered desc — first hit is latest
        map.set(r.userId, {
            mainAddress: r.collectionMainAddress,
            city: r.collectionCity,
            state: r.collectionState,
            pincode: r.collectionPincode,
            fullAddress: r.collectionAddress,
        });
    }
    return map;
}

export async function getLatestThyrocareAddress(userId: string): Promise<ThyrocareAddress | null> {
    const map = await getLatestThyrocareAddresses([userId]);
    return map.get(userId) ?? null;
}

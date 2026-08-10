/**
 * Idempotent helpers to mark admin-facing entities as opened/viewed.
 * Uses updateMany so repeated calls are safe (no error if already opened or missing).
 */
import { prisma } from '@/lib/prisma/db';

export const ADMIN_OPENABLE_ENTITIES = [
    'ipd',
    'waitlist',
    'user',
    'consultation',
    'bloodTest',
    'order',
] as const;

export type AdminOpenableEntity = (typeof ADMIN_OPENABLE_ENTITIES)[number];

export function isAdminOpenableEntity(value: unknown): value is AdminOpenableEntity {
    return (
        typeof value === 'string' &&
        (ADMIN_OPENABLE_ENTITIES as readonly string[]).includes(value)
    );
}

/**
 * Mark a single entity as opened. Returns whether any row was updated.
 * Safe to call repeatedly; never throws for missing/already-opened rows.
 */
export async function markEntityOpened(
    entity: AdminOpenableEntity,
    id: string,
): Promise<{ updated: boolean }> {
    if (!id) return { updated: false };

    const where = { id, isOpened: false };
    const data = { isOpened: true };

    let count = 0;
    switch (entity) {
        case 'ipd':
            count = (await prisma.iPD.updateMany({ where, data })).count;
            break;
        case 'waitlist':
            count = (await prisma.waitlistUser.updateMany({ where, data })).count;
            break;
        case 'user':
            count = (await prisma.user.updateMany({ where, data })).count;
            break;
        case 'consultation':
            count = (await prisma.consultation.updateMany({ where, data })).count;
            break;
        case 'bloodTest':
            count = (await prisma.bloodReport.updateMany({ where, data })).count;
            break;
        case 'order':
            count = (await prisma.order.updateMany({ where, data })).count;
            break;
        default:
            return { updated: false };
    }

    return { updated: count > 0 };
}

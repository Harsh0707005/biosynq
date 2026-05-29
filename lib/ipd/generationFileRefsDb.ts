import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import type { IpdGenerationFileRefs } from '@/lib/ipd/generationFileRefs';

let columnAvailableCache: boolean | null = null;

/** True when DB migration for IPD.generationFileRefs has been applied. */
export async function generationFileRefsColumnAvailable(): Promise<boolean> {
    if (columnAvailableCache !== null) return columnAvailableCache;
    try {
        await prisma.$queryRaw`SELECT "generationFileRefs" FROM "IPD" LIMIT 0`;
        columnAvailableCache = true;
    } catch {
        columnAvailableCache = false;
    }
    return columnAvailableCache;
}

/** Load stored snapshots for IPD rows (empty map if column missing or no data). */
export async function fetchGenerationFileRefsMap(
    ipdIds: string[],
): Promise<Map<string, unknown>> {
    const map = new Map<string, unknown>();
    if (ipdIds.length === 0) return map;
    if (!(await generationFileRefsColumnAvailable())) return map;

    const rows = await prisma.$queryRaw<Array<{ id: string; generationFileRefs: unknown }>>(
        Prisma.sql`SELECT id, "generationFileRefs" FROM "IPD" WHERE id IN (${Prisma.join(ipdIds)})`,
    );

    for (const row of rows) {
        if (row.generationFileRefs != null) {
            map.set(row.id, row.generationFileRefs);
        }
    }
    return map;
}

/** Include on IPD create/update only when the DB column exists. */
export async function generationFileRefsCreatePayload(
    refs: IpdGenerationFileRefs,
): Promise<{ generationFileRefs: Prisma.InputJsonValue } | Record<string, never>> {
    if (!(await generationFileRefsColumnAvailable())) return {};
    return {
        generationFileRefs: JSON.parse(JSON.stringify(refs)) as Prisma.InputJsonValue,
    };
}

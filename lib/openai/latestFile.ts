import { prisma } from '@/lib/prisma/db';
import type { OpenAiFileType } from '@prisma/client';

async function getLatestOpenAiFileRecord(fileType: OpenAiFileType) {
    return prisma.openAIFile.findFirst({
        where: { fileType },
        orderBy: [
            // Prefer OpenAI's own created timestamp (maps to "latest upload" better).
            { openaiCreatedAt: 'desc' },
            // Fallback to the row's createdAt if OpenAI timestamp is missing.
            { createdAt: 'desc' },
        ],
        select: { openaiFileId: true },
    });
}

export async function getLatestOpenAiFileId(fileType: OpenAiFileType): Promise<string | null> {
    const rec = await getLatestOpenAiFileRecord(fileType);
    return rec?.openaiFileId ?? null;
}

export async function getLatestOpenAiFileIdsOrNull(
    fileTypes: OpenAiFileType[],
): Promise<string[] | null> {
    const ids = await Promise.all(fileTypes.map((t) => getLatestOpenAiFileId(t)));
    if (ids.some((id) => !id)) return null;
    return ids as string[];
}


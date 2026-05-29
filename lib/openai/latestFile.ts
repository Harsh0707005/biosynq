import { prisma } from '@/lib/prisma/db';
import type { OpenAiFileType } from '@prisma/client';

export type OpenAiFileRecord = {
    fileType: OpenAiFileType;
    openaiFileId: string;
    name: string;
    openaiCreatedAt: Date | null;
};

async function getLatestOpenAiFileRecord(fileType: OpenAiFileType): Promise<OpenAiFileRecord | null> {
    return prisma.openAIFile.findFirst({
        where: { fileType },
        orderBy: [
            // Prefer OpenAI's own created timestamp (maps to "latest upload" better).
            { openaiCreatedAt: 'desc' },
            // Fallback to the row's createdAt if OpenAI timestamp is missing.
            { createdAt: 'desc' },
        ],
        select: {
            fileType: true,
            openaiFileId: true,
            name: true,
            openaiCreatedAt: true,
        },
    });
}

export async function getLatestOpenAiFilesByTypes(
    fileTypes: OpenAiFileType[],
): Promise<OpenAiFileRecord[]> {
    const records = await Promise.all(fileTypes.map((t) => getLatestOpenAiFileRecord(t)));
    return records.filter((r): r is OpenAiFileRecord => r != null);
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


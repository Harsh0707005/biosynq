import { prisma } from '@/lib/prisma/db';
import type { OpenAiFileType } from '@prisma/client';

async function getLatestAnthropicFileRecord(fileType: OpenAiFileType) {
  return prisma.anthropicFile.findFirst({
    where: { fileType },
    orderBy: [
      { anthropicCreatedAt: 'desc' },
      { createdAt: 'desc' },
    ],
    select: { anthropicFileId: true },
  });
}

export async function getLatestAnthropicFileId(fileType: OpenAiFileType): Promise<string | null> {
  const rec = await getLatestAnthropicFileRecord(fileType);
  return rec?.anthropicFileId ?? null;
}

export async function getLatestAnthropicFileIdsOrNull(
  fileTypes: OpenAiFileType[],
): Promise<string[] | null> {
  const ids = await Promise.all(fileTypes.map((t) => getLatestAnthropicFileId(t)));
  if (ids.some((id) => !id)) return null;
  return ids as string[];
}

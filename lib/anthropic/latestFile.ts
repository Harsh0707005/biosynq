import type { OpenAiFileType } from '@prisma/client';
import { resolveAnthropicFileId, resolveAnthropicFileIdsOrNull } from '@/lib/anthropic/resolveFile';

/** @deprecated Prefer resolveAnthropicFileId — validates ID against Anthropic API */
export async function getLatestAnthropicFileId(fileType: OpenAiFileType): Promise<string | null> {
  return resolveAnthropicFileId(fileType);
}

export async function getLatestAnthropicFileIdsOrNull(
  fileTypes: OpenAiFileType[],
): Promise<string[] | null> {
  return resolveAnthropicFileIdsOrNull(fileTypes);
}

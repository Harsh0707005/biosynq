import { prisma } from '@/lib/prisma/db';
import type { OpenAiFileType } from '@prisma/client';
import {
  ANTHROPIC_ENV_FILE_MAP,
  ANTHROPIC_FILES_BETA,
  ANTHROPIC_FILES_URL,
  ANTHROPIC_VERSION,
  getEnvAnthropicFileId,
  inferAnthropicFileType,
} from '@/lib/anthropic/fileConfig';

interface ListedFile {
  id: string;
  filename: string;
  created_at: number;
}

let cachedList: ListedFile[] | null = null;
let cacheAt = 0;
const CACHE_MS = 60_000;

async function anthropicFetch(apiKey: string, path: string): Promise<Response> {
  return fetch(`${ANTHROPIC_FILES_URL}${path}`, {
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': ANTHROPIC_VERSION,
      'anthropic-beta': ANTHROPIC_FILES_BETA,
    },
    cache: 'no-store',
  });
}

export async function anthropicFileExists(apiKey: string, fileId: string): Promise<boolean> {
  const res = await anthropicFetch(apiKey, `/${encodeURIComponent(fileId)}`);
  return res.ok;
}

async function listAnthropicFiles(apiKey: string): Promise<ListedFile[]> {
  const now = Date.now();
  if (cachedList && now - cacheAt < CACHE_MS) return cachedList;

  const files: ListedFile[] = [];
  let hasMore = true;
  let afterId: string | null = null;

  while (hasMore) {
    const url = afterId
      ? `${ANTHROPIC_FILES_URL}?after_id=${encodeURIComponent(afterId)}&limit=100`
      : `${ANTHROPIC_FILES_URL}?limit=100`;

    const response = await fetch(url, {
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': ANTHROPIC_VERSION,
        'anthropic-beta': ANTHROPIC_FILES_BETA,
      },
      cache: 'no-store',
    });

    if (!response.ok) {
      if (response.status === 404 && files.length > 0) break;
      return files;
    }

    const payload = await response.json() as {
      data?: ListedFile[];
      has_more?: boolean;
      last_id?: string;
    };
    const chunk = payload.data ?? [];
    files.push(...chunk);
    hasMore = Boolean(payload.has_more) && chunk.length > 0;
    afterId = hasMore ? (payload.last_id ?? chunk[chunk.length - 1]?.id ?? null) : null;
  }

  cachedList = files;
  cacheAt = now;
  return files;
}

async function upsertAnthropicFile(fileType: OpenAiFileType, fileId: string, filename: string): Promise<void> {
  await prisma.anthropicFile.upsert({
    where: { anthropicFileId: fileId },
    update: { name: filename, fileType },
    create: { anthropicFileId: fileId, name: filename, fileType },
  });
}

function pickNewestForType(files: ListedFile[], fileType: OpenAiFileType): ListedFile | null {
  const matches = files
    .filter((f) => inferAnthropicFileType(f.filename) === fileType)
    .sort((a, b) => b.created_at - a.created_at);
  return matches[0] ?? null;
}

/**
 * Resolve a live Anthropic file ID for a rulebook type (DB → env → API list).
 */
export async function resolveAnthropicFileId(fileType: OpenAiFileType): Promise<string | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;

  const dbRec = await prisma.anthropicFile.findFirst({
    where: { fileType },
    orderBy: [{ anthropicCreatedAt: 'desc' }, { createdAt: 'desc' }],
    select: { anthropicFileId: true, name: true },
  });

  if (dbRec?.anthropicFileId && await anthropicFileExists(apiKey, dbRec.anthropicFileId)) {
    return dbRec.anthropicFileId;
  }

  if (dbRec?.anthropicFileId) {
    console.warn(`[AnthropicFiles] Stale DB file for ${fileType}: ${dbRec.anthropicFileId}`);
  }

  const envId = getEnvAnthropicFileId(fileType);
  if (envId && await anthropicFileExists(apiKey, envId)) {
    const meta = ANTHROPIC_ENV_FILE_MAP.find((e) => e.fileType === fileType);
    await upsertAnthropicFile(fileType, envId, meta?.filename ?? dbRec?.name ?? fileType);
    return envId;
  }

  const listed = await listAnthropicFiles(apiKey);
  const match = pickNewestForType(listed, fileType);
  if (match && await anthropicFileExists(apiKey, match.id)) {
    await upsertAnthropicFile(fileType, match.id, match.filename);
    console.log(`[AnthropicFiles] Resolved ${fileType} from API list → ${match.id}`);
    return match.id;
  }

  return null;
}

export async function resolveAnthropicFileIdsOrNull(
  fileTypes: OpenAiFileType[],
): Promise<string[] | null> {
  const ids = await Promise.all(fileTypes.map((t) => resolveAnthropicFileId(t)));
  if (ids.some((id) => !id)) {
    const missing = fileTypes.filter((_, i) => !ids[i]);
    console.error('[AnthropicFiles] Missing file IDs for types:', missing.join(', '));
    return null;
  }
  return ids as string[];
}

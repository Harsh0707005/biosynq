import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma/db';
import {
  ANTHROPIC_ENV_FILE_MAP,
  ANTHROPIC_FILES_BETA,
  ANTHROPIC_FILES_URL,
  ANTHROPIC_VERSION,
  inferAnthropicFileType,
} from '@/lib/anthropic/fileConfig';
import { anthropicFileExists } from '@/lib/anthropic/resolveFile';
import { enrichRowsWithS3Availability } from '@/lib/storage/enrichS3Availability';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

interface AnthropicFile {
  id: string;
  filename: string;
  size: number;
  created_at: number;
  status?: string;
}

function isAdminAuthed(token: string | undefined): boolean {
  if (!token) return false;
  const expected = createHash('sha256')
    .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
    .digest('hex');
  return token === expected;
}

async function syncDbFromAnthropic(apiKey: string): Promise<void> {
  const files: AnthropicFile[] = [];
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
      const details = await response.text();
      // Pagination can 404 if after_id is stale — keep files synced so far
      if (response.status === 404 && files.length > 0) {
        console.warn('[admin/anthropic-files] list pagination 404 — stopping sync with partial results');
        hasMore = false;
        break;
      }
      throw new Error(`[Anthropic files] status ${response.status}: ${details.slice(0, 300)}`);
    }

    const payload = await response.json() as { data?: AnthropicFile[]; has_more?: boolean; last_id?: string };
    const chunk = payload.data ?? [];
    files.push(...chunk);

    await Promise.all(
      chunk
        .map((f) => {
          const fileType = inferAnthropicFileType(f.filename);
          if (!fileType) return null;
          return prisma.anthropicFile.upsert({
            where: { anthropicFileId: f.id },
            update: {
              name: f.filename,
              fileType,
              bytes: f.size ?? null,
              anthropicCreatedAt: typeof f.created_at === 'number' ? new Date(f.created_at * 1000) : null,
              status: f.status ?? null,
            },
            create: {
              anthropicFileId: f.id,
              name: f.filename,
              fileType,
              bytes: f.size ?? null,
              anthropicCreatedAt: typeof f.created_at === 'number' ? new Date(f.created_at * 1000) : null,
              status: f.status ?? null,
            },
          });
        })
        .filter(Boolean),
    );

    hasMore = Boolean(payload.has_more) && chunk.length > 0;
    afterId = hasMore ? (payload.last_id ?? chunk[chunk.length - 1]?.id ?? null) : null;
  }

  files.sort((a, b) => b.created_at - a.created_at);
}

async function seedFromEnv(apiKey?: string): Promise<void> {
  await Promise.all(
    ANTHROPIC_ENV_FILE_MAP
      .map(({ envKey, fileType, filename }) => {
        const fileId = process.env[envKey];
        if (!fileId) return null;
        if (apiKey) {
          return anthropicFileExists(apiKey, fileId).then((ok) => {
            if (!ok) {
              console.warn(`[admin/anthropic-files] Env file ID invalid for ${fileType}: ${fileId}`);
              return null;
            }
            return prisma.anthropicFile.upsert({
              where: { anthropicFileId: fileId },
              update: { name: filename, fileType },
              create: { anthropicFileId: fileId, name: filename, fileType },
            });
          });
        }
        return prisma.anthropicFile.upsert({
          where: { anthropicFileId: fileId },
          update: { name: filename, fileType },
          create: { anthropicFileId: fileId, name: filename, fileType },
        });
      })
      .filter(Boolean),
  );
}

export async function GET(req: NextRequest) {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!isAdminAuthed(token)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  const syncRequested = req.nextUrl.searchParams.get('sync') === '1';

  if (syncRequested) {
    // Always seed env-defined IDs first (no-op if already present)
    await seedFromEnv(apiKey);

    if (apiKey) {
      try {
        await syncDbFromAnthropic(apiKey);
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Unknown sync error';
        console.error('[admin/anthropic-files] syncDbFromAnthropic failed:', message);
      }
    }
  }

  // On first load (no sync), seed from env if DB is empty
  const count = await prisma.anthropicFile.count();
  if (count === 0) {
    await seedFromEnv(apiKey);
  }

  const dbFiles = await prisma.anthropicFile.findMany({
    select: {
      id: true,
      anthropicFileId: true,
      name: true,
      fileType: true,
      bytes: true,
      anthropicCreatedAt: true,
      status: true,
      s3Key: true,
      createdAt: true,
    },
    orderBy: [
      { anthropicCreatedAt: 'desc' },
      { createdAt: 'desc' },
    ],
  });

  const files = await enrichRowsWithS3Availability(dbFiles);

  return NextResponse.json({ files, total: files.length });
}

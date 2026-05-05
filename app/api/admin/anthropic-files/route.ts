import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma/db';
import type { OpenAiFileType } from '@prisma/client';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';
const ANTHROPIC_FILES_URL = 'https://api.anthropic.com/v1/files';
const ANTHROPIC_VERSION = '2023-06-01';
const ANTHROPIC_FILES_BETA = 'files-api-2025-04-14';

interface AnthropicFile {
  id: string;
  filename: string;
  size: number;
  created_at: number;
  status?: string;
}

function normalizeFilename(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
}

function isAdminAuthed(token: string | undefined): boolean {
  if (!token) return false;
  const expected = createHash('sha256')
    .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
    .digest('hex');
  return token === expected;
}

function inferFileType(filename: string): OpenAiFileType | null {
  const n = normalizeFilename(filename);
  if (n.includes('QUESTIONNAIRE_SCORING_MAP')) return 'QUESTIONNAIRE_SCORING_MAP';
  if (n.includes('BODY_SCORE_ENGINE')) return 'BODY_SCORE_ENGINE';
  if (n.includes('LAB_INTERPRETATION') && n.includes('NORMALIZATION')) return 'LAB_RULEBOOK';
  if (n.includes('LAB_RULEBOOK')) return 'LAB_RULEBOOK';
  if (n.includes('CLINICAL_RULEBOOK')) return 'CLINICAL_RULEBOOK';
  if (n.includes('PRICING_RULEBOOK')) return 'PRICING_RULEBOOK';
  if (n.includes('DIETARY_RULEBOOK')) return 'DIETARY_RULEBOOK';
  if (n.includes('SKU_MASTER') && n.includes('LIST')) return 'SKU_MASTER_LIST';
  if (n.includes('MASTER_QUESTIONNAIRE')) return 'MASTER_QUESTIONNAIRE';
  if (n.includes('REPORTING_GOVERNANCE')) return 'REPORTING_GOVERNANCE';
  if (n.includes('IPD_REPORT_SKILL')) return 'IPD_REPORT_SKILL';
  if (n.includes('DOCTOR_REPORT_SKILL')) return 'DOCTOR_REPORT_SKILL';
  return null;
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
      throw new Error(`[Anthropic files] status ${response.status}: ${details.slice(0, 300)}`);
    }

    const payload = await response.json() as { data?: AnthropicFile[]; has_more?: boolean; last_id?: string };
    const chunk = payload.data ?? [];
    files.push(...chunk);

    await Promise.all(
      chunk
        .map((f) => {
          const fileType = inferFileType(f.filename);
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

// Mapping from env var name → { fileType, filename }
const ENV_FILE_MAP: Array<{ envKey: string; fileType: OpenAiFileType; filename: string }> = [
  { envKey: 'ANTHROPIC_DOCTOR_REPORT_SKILL_FILE_ID', fileType: 'DOCTOR_REPORT_SKILL', filename: 'UVERAA_DOCTOR_REPORT_SKILL.md' },
  { envKey: 'ANTHROPIC_IPD_SKILL_FILE_ID', fileType: 'IPD_REPORT_SKILL', filename: 'UVERAA_IPD_REPORT_SKILL.md' },
  { envKey: 'ANTHROPIC_REPORTING_GOVERNANCE_FILE_ID', fileType: 'REPORTING_GOVERNANCE', filename: 'UVERAA_-_REPORTING_GOVERNANCE_V1_1.docx' },
  { envKey: 'ANTHROPIC_MASTER_QUESTIONNAIRE_FILE_ID', fileType: 'MASTER_QUESTIONNAIRE', filename: 'UVERAA_MASTER_QUESTIONNAIRE_V2.docx' },
  { envKey: 'ANTHROPIC_SKU_MASTER_FILE_ID', fileType: 'SKU_MASTER_LIST', filename: 'Uveraa_SKU_Master_List.xlsx' },
  { envKey: 'ANTHROPIC_DIETARY_RULEBOOK_FILE_ID', fileType: 'DIETARY_RULEBOOK', filename: 'UVERAA_-_DIETARY_RULEBOOK_V1_1.docx' },
  { envKey: 'ANTHROPIC_PRICING_RULEBOOK_FILE_ID', fileType: 'PRICING_RULEBOOK', filename: 'UVERAA_PRICING_RULEBOOK_V11.docx' },
  { envKey: 'ANTHROPIC_CLINICAL_RULEBOOK_FILE_ID', fileType: 'CLINICAL_RULEBOOK', filename: 'UVERAA_CLINICAL_RULEBOOK_V1_2.docx' },
  { envKey: 'ANTHROPIC_LAB_RULEBOOK_FILE_ID', fileType: 'LAB_RULEBOOK', filename: 'UVERAA LAB INTERPRETATION & NORMALIZATION RULEBOOK.docx' },
  { envKey: 'ANTHROPIC_BSE_FILE_ID', fileType: 'BODY_SCORE_ENGINE', filename: 'UVERAA_-_BODY_SCORE_ENGINE_V1_1.docx' },
  { envKey: 'ANTHROPIC_QSM_FILE_ID', fileType: 'QUESTIONNAIRE_SCORING_MAP', filename: 'UVERAA_QUESTIONNAIRE_SCORING_MAP_V2_1.docx' },
];

async function seedFromEnv(): Promise<void> {
  await Promise.all(
    ENV_FILE_MAP
      .map(({ envKey, fileType, filename }) => {
        const fileId = process.env[envKey];
        if (!fileId) return null;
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
    await seedFromEnv();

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
    await seedFromEnv();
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
      createdAt: true,
    },
    orderBy: [
      { anthropicCreatedAt: 'desc' },
      { createdAt: 'desc' },
    ],
  });

  return NextResponse.json({ files: dbFiles, total: dbFiles.length });
}

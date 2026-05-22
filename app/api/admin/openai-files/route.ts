import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma/db';
import type { OpenAiFileType } from '@prisma/client';
import { enrichRowsWithS3Availability } from '@/lib/storage/enrichS3Availability';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';
const OPENAI_FILES_URL = 'https://api.openai.com/v1/files?limit=100';

interface OpenAiFile {
    id: string;
    filename: string;
    bytes: number;
    created_at: number;
    purpose: string;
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

function formatOpenAiErrorStatus(status: number): string {
    if (status === 401) return 'Invalid OpenAI API key';
    if (status === 429) return 'OpenAI rate limit reached';
    if (status >= 500) return 'OpenAI server error';
    return 'OpenAI request failed';
}

function inferFileTypeFromFilename(filename: string): OpenAiFileType | null {
    const n = normalizeFilename(filename);

    if (n.includes('QUESTIONNAIRE_SCORING_MAP')) return 'QUESTIONNAIRE_SCORING_MAP';
    if (n.includes('BODY_SCORE_ENGINE')) return 'BODY_SCORE_ENGINE';

    // "LAB INTERPRETATION & NORMALIZATION RULEBOOK" -> LAB_RULEBOOK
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

async function syncDbFromOpenAi(apiKey: string): Promise<void> {
    const files: OpenAiFile[] = [];
    let hasMore = true;
    let after: string | null = null;

    while (hasMore) {
        const url = after ? `${OPENAI_FILES_URL}&after=${encodeURIComponent(after)}` : OPENAI_FILES_URL;
        const response = await fetch(url, {
            headers: {
                Authorization: `Bearer ${apiKey}`,
            },
            cache: 'no-store',
        });

        if (!response.ok) {
            const details = await response.text();
            throw new Error(`[OpenAI files] ${formatOpenAiErrorStatus(response.status)}: ${details.slice(0, 300)}`);
        }

        const payload = await response.json() as { data?: OpenAiFile[]; has_more?: boolean };
        const chunk = payload.data ?? [];
        files.push(...chunk);

        // Upsert only files matching our known types.
        await Promise.all(
            chunk
                .map((f) => {
                    const fileType = inferFileTypeFromFilename(f.filename);
                    if (!fileType) return null;
                    return prisma.openAIFile.upsert({
                        where: { openaiFileId: f.id },
                        update: {
                            name: f.filename,
                            fileType,
                            purpose: f.purpose,
                            bytes: f.bytes,
                            openaiCreatedAt: typeof f.created_at === 'number' ? new Date(f.created_at * 1000) : null,
                            status: f.status ?? null,
                        },
                        create: {
                            openaiFileId: f.id,
                            name: f.filename,
                            fileType,
                            purpose: f.purpose,
                            bytes: f.bytes,
                            openaiCreatedAt: typeof f.created_at === 'number' ? new Date(f.created_at * 1000) : null,
                            status: f.status ?? null,
                        },
                    });
                })
                .filter(Boolean),
        );

        hasMore = Boolean(payload.has_more) && chunk.length > 0;
        after = hasMore ? chunk[chunk.length - 1]?.id ?? null : null;
    }

    // Also include a small deterministic ordering (not required for upsert).
    files.sort((a, b) => b.created_at - a.created_at);
}

export async function GET(req: NextRequest) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const apiKey = process.env.OPENAI_API_KEY;
    const syncRequested = req.nextUrl.searchParams.get('sync') === '1';
    // By default, list DB only (upload endpoint populates it).
    // Optional: sync from OpenAI when explicitly requested.
    if (syncRequested && apiKey) {
        try {
            await syncDbFromOpenAi(apiKey);
        } catch (e) {
            const message = e instanceof Error ? e.message : 'Unknown sync error';
            console.error('[admin/openai-files] syncDbFromOpenAi failed:', message);
        }
    }

    const dbFiles = await prisma.openAIFile.findMany({
        select: {
            id: true,
            openaiFileId: true,
            name: true,
            fileType: true,
            purpose: true,
            bytes: true,
            openaiCreatedAt: true,
            status: true,
            s3Key: true,
            createdAt: true,
        },
        orderBy: [
            { openaiCreatedAt: 'desc' },
            { createdAt: 'desc' },
        ],
    });

    const files = await enrichRowsWithS3Availability(dbFiles);

    return NextResponse.json({
        files,
        total: files.length,
    });
}

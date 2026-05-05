import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createHash } from 'crypto';
import { prisma } from '@/lib/prisma/db';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';
const OPENAI_UPLOAD_URL = 'https://api.openai.com/v1/files';
const ANTHROPIC_UPLOAD_URL = 'https://api.anthropic.com/v1/files';
const ANTHROPIC_VERSION = '2023-06-01';
const ANTHROPIC_FILES_BETA = 'files-api-2025-04-14';

const OPENAI_FILE_TYPE_VALUES = [
    'QUESTIONNAIRE_SCORING_MAP',
    'BODY_SCORE_ENGINE',
    'LAB_RULEBOOK',
    'CLINICAL_RULEBOOK',
    'PRICING_RULEBOOK',
    'DIETARY_RULEBOOK',
    'SKU_MASTER_LIST',
    'MASTER_QUESTIONNAIRE',
    'REPORTING_GOVERNANCE',
    'IPD_REPORT_SKILL',
    'DOCTOR_REPORT_SKILL',
] as const;

type OpenAiFileTypeValue = (typeof OPENAI_FILE_TYPE_VALUES)[number];

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

export async function POST(req: NextRequest) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const openaiKey = process.env.OPENAI_API_KEY;
    const anthropicKey = process.env.ANTHROPIC_API_KEY;

    if (!openaiKey) {
        return NextResponse.json({ error: 'OPENAI_API_KEY is not configured' }, { status: 500 });
    }

    const form = await req.formData();
    const fileType = form.get('fileType');
    const fileEntry = form.get('file');

    if (!fileType || typeof fileType !== 'string') {
        return NextResponse.json({ error: 'Missing fileType' }, { status: 400 });
    }

    if (!OPENAI_FILE_TYPE_VALUES.includes(fileType as OpenAiFileTypeValue)) {
        return NextResponse.json({ error: 'Invalid fileType' }, { status: 400 });
    }

    if (!fileEntry || typeof fileEntry === 'string') {
        return NextResponse.json({ error: 'Missing file upload' }, { status: 400 });
    }

    const file = fileEntry as unknown as Blob & { name?: string };
    const filename = (file && 'name' in file ? file.name : undefined) || 'upload';

    // ── Upload to OpenAI ──────────────────────────────────────────────────────
    const openaiForm = new FormData();
    openaiForm.append('file', file, filename);
    openaiForm.append('purpose', 'assistants');

    // ── Upload to Anthropic ───────────────────────────────────────────────────
    const anthropicForm = new FormData();
    anthropicForm.append('file', file, filename);

    const [openaiRes, anthropicRes] = await Promise.all([
        fetch(OPENAI_UPLOAD_URL, {
            method: 'POST',
            headers: { Authorization: `Bearer ${openaiKey}` },
            body: openaiForm,
        }),
        anthropicKey
            ? fetch(ANTHROPIC_UPLOAD_URL, {
                method: 'POST',
                headers: {
                    'x-api-key': anthropicKey,
                    'anthropic-version': ANTHROPIC_VERSION,
                    'anthropic-beta': ANTHROPIC_FILES_BETA,
                },
                body: anthropicForm,
            })
            : Promise.resolve(null),
    ]);

    type OpenAiUploadData = { id?: string; filename?: string; bytes?: number; created_at?: number; purpose?: string; status?: string };
    type AnthropicUploadData = { id?: string; filename?: string; size?: number; created_at?: number; status?: string };

    const openaiData = (await openaiRes.json()) as OpenAiUploadData;
    const anthropicData = anthropicRes
        ? (await anthropicRes.json()) as AnthropicUploadData
        : null;

    if (!openaiRes.ok || !openaiData?.id) {
        return NextResponse.json(
            { error: 'OpenAI upload failed', details: openaiData || null },
            { status: 502 },
        );
    }

    const openaiCreatedAt = typeof openaiData.created_at === 'number'
        ? new Date(openaiData.created_at * 1000)
        : null;

    // Persist OpenAI record
    await prisma.openAIFile.upsert({
        where: { openaiFileId: openaiData.id },
        update: {
            fileType: fileType as OpenAiFileTypeValue,
            name: openaiData.filename || filename,
            purpose: openaiData.purpose ?? null,
            bytes: typeof openaiData.bytes === 'number' ? openaiData.bytes : null,
            openaiCreatedAt,
            status: openaiData.status ?? null,
        },
        create: {
            openaiFileId: openaiData.id,
            fileType: fileType as OpenAiFileTypeValue,
            name: openaiData.filename || filename,
            purpose: openaiData.purpose ?? null,
            bytes: typeof openaiData.bytes === 'number' ? openaiData.bytes : null,
            openaiCreatedAt,
            status: openaiData.status ?? null,
        },
    });

    // Persist Anthropic record if upload succeeded
    let anthropicFileId: string | null = null;
    if (anthropicData?.id && anthropicRes?.ok) {
        anthropicFileId = anthropicData.id;
        const anthropicCreatedAt = typeof anthropicData.created_at === 'number'
            ? new Date(anthropicData.created_at * 1000)
            : null;
        await prisma.anthropicFile.upsert({
            where: { anthropicFileId: anthropicData.id },
            update: {
                fileType: fileType as OpenAiFileTypeValue,
                name: anthropicData.filename || filename,
                bytes: typeof anthropicData.size === 'number' ? anthropicData.size : null,
                anthropicCreatedAt,
                status: anthropicData.status ?? null,
            },
            create: {
                anthropicFileId: anthropicData.id,
                fileType: fileType as OpenAiFileTypeValue,
                name: anthropicData.filename || filename,
                bytes: typeof anthropicData.size === 'number' ? anthropicData.size : null,
                anthropicCreatedAt,
                status: anthropicData.status ?? null,
            },
        });
    }

    return NextResponse.json({
        success: true,
        openaiFileId: openaiData.id,
        anthropicFileId,
        anthropicSkipped: !anthropicKey,
    });
}

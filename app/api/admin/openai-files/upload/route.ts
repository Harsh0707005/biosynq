import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createHash } from 'crypto';
import { prisma } from '@/lib/prisma/db';
import { persistSkuMasterXlsx } from '@/lib/pricing/skuMasterServer';
import {
    buildRulebookKey,
    isS3Configured,
    newRulebookVersionId,
    uploadToS3,
} from '@/lib/storage/s3';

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
    'WHATSAPP_SALES_RULEBOOK',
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

    if (fileType === 'WHATSAPP_SALES_RULEBOOK' && !filename.toLowerCase().endsWith('.txt')) {
        return NextResponse.json({ error: 'WHATSAPP_SALES_RULEBOOK only accepts .txt files' }, { status: 400 });
    }

    if (fileType === 'SKU_MASTER_LIST' && !filename.toLowerCase().endsWith('.xlsx')) {
        return NextResponse.json({ error: 'SKU master list must be an .xlsx workbook' }, { status: 400 });
    }

    const fileBytes = Buffer.from(await file.arrayBuffer());
    const contentType = file.type || 'application/octet-stream';

    let skuMasterLocal: { path: string; rowCount: number } | null = null;
    if (fileType === 'SKU_MASTER_LIST') {
        try {
            skuMasterLocal = await persistSkuMasterXlsx(fileBytes);
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Failed to parse or save SKU master';
            const isParseError =
                message.includes('No SKU rows') ||
                message.toLowerCase().includes('parse') ||
                message.toLowerCase().includes('header');
            return NextResponse.json(
                { error: message },
                { status: isParseError ? 400 : 500 },
            );
        }
    }

    const openaiBlob = new Blob([fileBytes], { type: contentType });
    const anthropicBlob = new Blob([fileBytes], { type: contentType });

    // ── Upload to OpenAI ──────────────────────────────────────────────────────
    const openaiForm = new FormData();
    openaiForm.append('file', openaiBlob, filename);
    openaiForm.append('purpose', 'assistants');

    // ── Upload to Anthropic ───────────────────────────────────────────────────
    const anthropicForm = new FormData();
    anthropicForm.append('file', anthropicBlob, filename);

    const rulebookVersionId = newRulebookVersionId();
    const rulebookS3Key = buildRulebookKey(fileType, rulebookVersionId, filename);

    const s3UploadPromise = isS3Configured()
        ? uploadToS3({
            key: rulebookS3Key,
            body: fileBytes,
            contentType,
        })
        : Promise.resolve(null);

    const [openaiRes, anthropicRes, s3Result] = await Promise.all([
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
        s3UploadPromise.catch((err) => {
            console.error('[openai-files/upload] S3 backup failed:', err);
            return null;
        }),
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

    const persistedS3Key = s3Result?.key ?? null;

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
            ...(persistedS3Key ? { s3Key: persistedS3Key } : {}),
        },
        create: {
            openaiFileId: openaiData.id,
            fileType: fileType as OpenAiFileTypeValue,
            name: openaiData.filename || filename,
            purpose: openaiData.purpose ?? null,
            bytes: typeof openaiData.bytes === 'number' ? openaiData.bytes : null,
            openaiCreatedAt,
            status: openaiData.status ?? null,
            s3Key: persistedS3Key,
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
                ...(persistedS3Key ? { s3Key: persistedS3Key } : {}),
            },
            create: {
                anthropicFileId: anthropicData.id,
                fileType: fileType as OpenAiFileTypeValue,
                name: anthropicData.filename || filename,
                bytes: typeof anthropicData.size === 'number' ? anthropicData.size : null,
                anthropicCreatedAt,
                status: anthropicData.status ?? null,
                s3Key: persistedS3Key,
            },
        });
    }

    return NextResponse.json({
        success: true,
        openaiFileId: openaiData.id,
        anthropicFileId,
        anthropicSkipped: !anthropicKey,
        s3Key: s3Result?.key ?? null,
        s3Skipped: !isS3Configured(),
        ...(skuMasterLocal
            ? { localPath: skuMasterLocal.path, rowCount: skuMasterLocal.rowCount }
            : {}),
    });
}

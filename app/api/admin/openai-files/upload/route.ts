import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createHash } from 'crypto';
import { prisma } from '@/lib/prisma/db';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';
const OPENAI_UPLOAD_URL = 'https://api.openai.com/v1/files';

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

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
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

    try {
        // Upload to OpenAI first, then persist the returned id in DB.
        const uploadForm = new FormData();
        uploadForm.append('file', file, filename);
        uploadForm.append('purpose', 'assistants');

        const response = await fetch(OPENAI_UPLOAD_URL, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiKey}`,
            },
            body: uploadForm,
        });

        const data = (await response.json()) as {
            id?: string;
            filename?: string;
            bytes?: number;
            created_at?: number;
            purpose?: string;
            status?: string;
        };

        if (!response.ok || !data?.id) {
            return NextResponse.json(
                { error: 'OpenAI upload failed', details: data || null },
                { status: 502 },
            );
        }

        const openaiCreatedAt = typeof data.created_at === 'number' ? new Date(data.created_at * 1000) : null;

        await prisma.openAIFile.upsert({
            where: { openaiFileId: data.id },
            update: {
                fileType: fileType as OpenAiFileTypeValue,
                name: data.filename || filename,
                purpose: data.purpose ?? null,
                bytes: typeof data.bytes === 'number' ? data.bytes : null,
                openaiCreatedAt,
                status: data.status ?? null,
            },
            create: {
                openaiFileId: data.id,
                fileType: fileType as OpenAiFileTypeValue,
                name: data.filename || filename,
                purpose: data.purpose ?? null,
                bytes: typeof data.bytes === 'number' ? data.bytes : null,
                openaiCreatedAt,
                status: data.status ?? null,
            },
        });

        return NextResponse.json({ success: true, openaiFileId: data.id });
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown upload error';
        return NextResponse.json({ error: 'Upload failed', details: message }, { status: 500 });
    }
}


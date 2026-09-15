import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { DevSafeModeBlockedError, isDevSafeMode, logDevSafeModeBlock } from '@/lib/env/devSafeMode';

const DEFAULT_GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION || 'v17.0';

const ALLOWED_MIME_TYPES: Record<string, string[]> = {
    IMAGE: ['image/jpeg', 'image/png'],
    VIDEO: ['video/mp4', 'video/3gpp'],
    DOCUMENT: ['application/pdf'],
};

const MAX_FILE_SIZES: Record<string, number> = {
    IMAGE: 5 * 1024 * 1024,
    VIDEO: 16 * 1024 * 1024,
    DOCUMENT: 100 * 1024 * 1024,
};

export async function POST(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Uploads land on the real WhatsApp Business account, shared with production.
    if (isDevSafeMode()) {
        logDevSafeModeBlock('whatsapp_template_media_upload');
        return NextResponse.json({ error: new DevSafeModeBlockedError('Uploading template media').message }, { status: 403 });
    }

    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
    if (!accessToken) {
        return NextResponse.json({ error: 'WhatsApp access token not configured' }, { status: 503 });
    }

    let formData: FormData;
    try {
        formData = await req.formData();
    } catch {
        return NextResponse.json({ error: 'Invalid form data' }, { status: 400 });
    }

    const file = formData.get('file') as File | null;
    const headerFormat = String(formData.get('headerFormat') ?? '').toUpperCase();

    if (!file) {
        return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    if (!['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerFormat)) {
        return NextResponse.json({ error: 'headerFormat must be IMAGE, VIDEO, or DOCUMENT' }, { status: 400 });
    }

    const allowed = ALLOWED_MIME_TYPES[headerFormat] ?? [];
    if (!allowed.includes(file.type)) {
        return NextResponse.json(
            { error: `Invalid file type for ${headerFormat}. Allowed: ${allowed.join(', ')}` },
            { status: 400 }
        );
    }

    const maxSize = MAX_FILE_SIZES[headerFormat] ?? 5 * 1024 * 1024;
    if (file.size > maxSize) {
        return NextResponse.json(
            { error: `File too large. Max size for ${headerFormat}: ${Math.round(maxSize / 1024 / 1024)}MB` },
            { status: 400 }
        );
    }

    try {
        // Step 1: Create upload session via Meta Resumable Upload API
        const initUrl = new URL(`https://graph.facebook.com/${DEFAULT_GRAPH_VERSION}/app/uploads`);
        initUrl.searchParams.set('file_name', file.name);
        initUrl.searchParams.set('file_length', String(file.size));
        initUrl.searchParams.set('file_type', file.type);
        initUrl.searchParams.set('access_token', accessToken);

        const initRes = await fetch(initUrl.toString(), { method: 'POST' });
        const initData = await initRes.json().catch(() => ({}));

        if (!initRes.ok || !initData?.id) {
            return NextResponse.json(
                { error: 'Failed to initiate media upload with Meta', detail: initData },
                { status: 502 }
            );
        }

        const uploadSessionId = String(initData.id);

        // Step 2: Upload file bytes
        const fileBytes = await file.arrayBuffer();
        const uploadUrl = `https://graph.facebook.com/${DEFAULT_GRAPH_VERSION}/${uploadSessionId}`;

        const uploadRes = await fetch(uploadUrl, {
            method: 'POST',
            headers: {
                Authorization: `OAuth ${accessToken}`,
                file_offset: '0',
                'Content-Type': 'application/octet-stream',
            },
            body: fileBytes,
        });

        const uploadData = await uploadRes.json().catch(() => ({}));

        if (!uploadRes.ok || !uploadData?.h) {
            return NextResponse.json(
                { error: 'Failed to upload media to Meta', detail: uploadData },
                { status: 502 }
            );
        }

        return NextResponse.json({ handle: String(uploadData.h) });
    } catch (err) {
        return NextResponse.json(
            { error: err instanceof Error ? err.message : 'Media upload failed' },
            { status: 500 }
        );
    }
}

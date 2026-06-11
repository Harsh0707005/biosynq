import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ADMIN_SESSION_COOKIE, isAdminAuthed } from '@/lib/admin/isAdminAuthed';
import {
    buildMediaKey,
    getPresignedViewUrl,
    isS3Configured,
    uploadToS3,
} from '@/lib/storage/s3';

const MAX_BYTES = 50 * 1024 * 1024; // 50 MB

export async function POST(req: NextRequest) {
    const cookieStore = await cookies();
    if (!isAdminAuthed(cookieStore.get(ADMIN_SESSION_COOKIE)?.value)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!isS3Configured()) {
        return NextResponse.json({ error: 'S3 is not configured' }, { status: 503 });
    }

    const form = await req.formData();
    const fileEntry = form.get('file');
    if (!fileEntry || typeof fileEntry === 'string') {
        return NextResponse.json({ error: 'Missing file' }, { status: 400 });
    }

    const file = fileEntry as unknown as Blob & { name?: string };
    const filename = (file && 'name' in file ? file.name : undefined) || 'upload';
    const contentType = file.type || 'application/octet-stream';
    const bytes = Buffer.from(await file.arrayBuffer());

    if (bytes.length > MAX_BYTES) {
        return NextResponse.json({ error: 'File exceeds 50 MB limit' }, { status: 413 });
    }

    const key = buildMediaKey(filename);
    await uploadToS3({ key, body: bytes, contentType });
    const url = await getPresignedViewUrl(key, 3600);

    return NextResponse.json({ key, url, filename, size: bytes.length, contentType });
}

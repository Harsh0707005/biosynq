import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ADMIN_SESSION_COOKIE, isAdminAuthed } from '@/lib/admin/isAdminAuthed';
import {
    getPresignedDownloadUrl,
    isS3Configured,
    isStoredS3Key,
    s3ObjectExists,
} from '@/lib/storage/s3';

export async function GET(req: NextRequest) {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!isS3Configured()) {
        return NextResponse.json({ error: 'S3 is not configured' }, { status: 503 });
    }

    const s3Key = req.nextUrl.searchParams.get('s3Key')?.trim() || null;

    if (!s3Key || !isStoredS3Key(s3Key)) {
        return NextResponse.json({ error: 'Missing or invalid S3 key' }, { status: 400 });
    }

    const exists = await s3ObjectExists(s3Key);
    if (!exists) {
        return NextResponse.json({ error: 'This version is not stored in S3' }, { status: 404 });
    }

    try {
        const url = await getPresignedDownloadUrl(s3Key);
        return NextResponse.json({ url, s3Key });
    } catch (err) {
        console.error('[admin/storage/download]', err);
        return NextResponse.json({ error: 'Failed to generate download URL' }, { status: 500 });
    }
}

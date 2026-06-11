import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ADMIN_SESSION_COOKIE, isAdminAuthed } from '@/lib/admin/isAdminAuthed';
import {
    deleteFromS3,
    getPresignedViewUrl,
    isS3Configured,
    listMediaObjects,
    MEDIA_PREFIX,
} from '@/lib/storage/s3';

function ext(key: string): string {
    return (key.split('.').pop() ?? '').toLowerCase();
}

function mediaType(key: string): 'image' | 'video' | 'file' {
    const e = ext(key);
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'avif'].includes(e)) return 'image';
    if (['mp4', 'mov', 'webm', 'avi', 'mkv'].includes(e)) return 'video';
    return 'file';
}

export async function GET(req: NextRequest) {
    const cookieStore = await cookies();
    if (!isAdminAuthed(cookieStore.get(ADMIN_SESSION_COOKIE)?.value)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!isS3Configured()) {
        return NextResponse.json({ error: 'S3 is not configured' }, { status: 503 });
    }

    const objects = await listMediaObjects();

    const items = await Promise.all(
        objects.map(async (obj) => {
            const url = await getPresignedViewUrl(obj.key, 3600);
            const filename = obj.key.replace(MEDIA_PREFIX, '').replace(/^[0-9a-f-]{36}-/, '');
            return {
                key: obj.key,
                filename,
                size: obj.size,
                lastModified: obj.lastModified,
                type: mediaType(obj.key),
                url,
            };
        }),
    );

    return NextResponse.json({ items });
}

export async function DELETE(req: NextRequest) {
    const cookieStore = await cookies();
    if (!isAdminAuthed(cookieStore.get(ADMIN_SESSION_COOKIE)?.value)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!isS3Configured()) {
        return NextResponse.json({ error: 'S3 is not configured' }, { status: 503 });
    }

    const { key } = (await req.json()) as { key?: string };
    if (!key?.startsWith(MEDIA_PREFIX)) {
        return NextResponse.json({ error: 'Invalid key' }, { status: 400 });
    }

    await deleteFromS3(key);
    return NextResponse.json({ success: true });
}

import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ADMIN_SESSION_COOKIE, isAdminAuthed } from '@/lib/admin/isAdminAuthed';
import { prisma } from '@/lib/prisma/db';
import { fetchWhatsAppMedia } from '@/lib/whatsapp/media';
import { downloadFromS3, MEDIA_PREFIX } from '@/lib/storage/s3';

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
}

function mediaIdFromPayload(rawPayload: unknown): string | null {
    const raw = asRecord(rawPayload);
    const mediaId = raw?.mediaId;
    return typeof mediaId === 'string' && mediaId.trim() ? mediaId.trim() : null;
}

function mimeFromPayload(rawPayload: unknown): string | null {
    const raw = asRecord(rawPayload);
    const mime = raw?.mediaMimeType;
    return typeof mime === 'string' && mime.trim() ? mime.trim() : null;
}

function s3KeyFromStoredUrl(mediaUrl: string): string | null {
    if (mediaUrl.startsWith(MEDIA_PREFIX)) return mediaUrl;
    try {
        const url = new URL(mediaUrl);
        const idx = url.pathname.indexOf(`/${MEDIA_PREFIX}`);
        if (idx >= 0) return url.pathname.slice(idx + 1);
        if (url.pathname.startsWith(`/${MEDIA_PREFIX}`)) return url.pathname.slice(1);
    } catch {
        // not a URL
    }
    return null;
}

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ messageId: string }> },
) {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { messageId } = await params;
    const message = await prisma.whatsAppMessage.findUnique({
        where: { id: messageId },
        select: {
            id: true,
            messageType: true,
            mediaUrl: true,
            rawPayload: true,
        },
    });
    if (!message) {
        return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    // Prefer already-persisted S3 object / public URL.
    if (message.mediaUrl) {
        const s3Key = s3KeyFromStoredUrl(message.mediaUrl);
        if (s3Key) {
            try {
                const bytes = await downloadFromS3(s3Key);
                const mime = mimeFromPayload(message.rawPayload) || 'application/octet-stream';
                return new NextResponse(new Uint8Array(bytes), {
                    status: 200,
                    headers: {
                        'Content-Type': mime,
                        'Cache-Control': 'private, max-age=86400',
                    },
                });
            } catch {
                // Fall through to Meta / redirect.
            }
        }

        if (/^https?:\/\//i.test(message.mediaUrl)) {
            return NextResponse.redirect(message.mediaUrl, 302);
        }
    }

    const mediaId = mediaIdFromPayload(message.rawPayload);
    if (!mediaId) {
        return NextResponse.json(
            { error: 'No media available for this message (may have expired)' },
            { status: 404 },
        );
    }

    try {
        const media = await fetchWhatsAppMedia(mediaId);
        return new NextResponse(new Uint8Array(media.bytes), {
            status: 200,
            headers: {
                'Content-Type': media.mimeType || mimeFromPayload(message.rawPayload) || 'application/octet-stream',
                'Cache-Control': 'private, max-age=3600',
            },
        });
    } catch (error) {
        console.error('[admin/whatsapp/media]', error);
        return NextResponse.json(
            { error: 'Failed to fetch media from WhatsApp (it may have expired)' },
            { status: 404 },
        );
    }
}

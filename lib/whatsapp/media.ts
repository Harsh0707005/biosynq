import { logAppError } from '@/lib/logging/appErrorLog';

const DEFAULT_GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION || 'v17.0';

export interface WhatsAppMediaBytes {
    bytes: Buffer;
    mimeType: string;
}

/**
 * Meta media download is a two-step Graph call:
 *   1. GET /{media-id} → short-lived CDN `url`
 *   2. GET that URL with the same Bearer token → raw bytes
 *
 * Assets expire on Meta after ~30 days, so callers should persist to S3 when possible.
 */
export async function fetchWhatsAppMedia(mediaId: string): Promise<WhatsAppMediaBytes> {
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    if (!token) {
        throw new Error('Missing WHATSAPP_ACCESS_TOKEN');
    }

    const id = String(mediaId ?? '').trim();
    if (!id) {
        throw new Error('mediaId is required');
    }

    const metaRes = await fetch(
        `https://graph.facebook.com/${DEFAULT_GRAPH_VERSION}/${encodeURIComponent(id)}`,
        {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
        },
    );
    const metaJson = (await metaRes.json().catch(() => ({}))) as {
        url?: string;
        mime_type?: string;
        error?: unknown;
    };
    if (!metaRes.ok || !metaJson.url) {
        logAppError('whatsapp.media.meta_lookup', new Error('Failed to resolve media URL'), {
            mediaId: id,
            status: metaRes.status,
            error: metaJson.error ?? metaJson,
        });
        throw new Error(`Failed to resolve WhatsApp media ${id}`);
    }

    const bytesRes = await fetch(metaJson.url, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
    });
    if (!bytesRes.ok) {
        throw new Error(`Failed to download WhatsApp media ${id} (${bytesRes.status})`);
    }

    const arrayBuffer = await bytesRes.arrayBuffer();
    const mimeType =
        metaJson.mime_type ||
        bytesRes.headers.get('content-type') ||
        'application/octet-stream';

    return { bytes: Buffer.from(arrayBuffer), mimeType };
}

export function extensionForMimeType(mimeType: string): string {
    const mime = mimeType.toLowerCase().split(';')[0].trim();
    switch (mime) {
        case 'image/jpeg':
            return 'jpg';
        case 'image/png':
            return 'png';
        case 'image/webp':
            return 'webp';
        case 'image/gif':
            return 'gif';
        case 'application/pdf':
            return 'pdf';
        default:
            return 'bin';
    }
}

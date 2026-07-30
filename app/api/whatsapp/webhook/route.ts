import { NextRequest, NextResponse } from 'next/server';
import { logAppError } from '@/lib/logging/appErrorLog';
import { applyWhatsAppDeliveryStatus, logInboundWhatsAppMessage } from '@/lib/whatsapp/messages';
import { handleInboundJourneyMessage, type IncomingWhatsappMessage } from '@/lib/whatsapp/journey/inboundHandler';
import { extensionForMimeType, fetchWhatsAppMedia } from '@/lib/whatsapp/media';
import {
    buildMediaKey,
    getMediaPublicUrl,
    isS3Configured,
    uploadToS3,
} from '@/lib/storage/s3';

async function persistInboundMediaToS3(
    mediaId: string,
    mimeType?: string,
    filename?: string,
): Promise<string | null> {
    if (!isS3Configured()) return null;
    try {
        const media = await fetchWhatsAppMedia(mediaId);
        const resolvedMime = media.mimeType || mimeType || 'application/octet-stream';
        const name = filename?.trim() || `wa-inbound.${extensionForMimeType(resolvedMime)}`;
        const key = buildMediaKey(name);
        await uploadToS3({ key, body: media.bytes, contentType: resolvedMime });
        return getMediaPublicUrl(key);
    } catch (error) {
        logAppError('whatsapp.webhook.persist_media', error, { mediaId, mimeType });
        return null;
    }
}

/** Human-readable fallback for message types that carry no text of their own. */
function describeInboundMessage(incoming: IncomingWhatsappMessage): string {
    switch (incoming.messageType) {
        case 'image':
            return 'Photo';
        case 'video':
            return 'Video';
        case 'audio':
            return incoming.isVoiceNote ? 'Voice message' : 'Audio';
        case 'sticker':
            return 'Sticker';
        case 'document':
            return incoming.mediaFilename || 'Document';
        case 'location': {
            const parts = [incoming.location?.name, incoming.location?.address].filter(Boolean);
            return parts.length ? `Location: ${parts.join(', ')}` : 'Location';
        }
        case 'contacts': {
            const names = (incoming.contacts ?? []).map((c) => c.name).filter(Boolean);
            return names.length ? `Contact: ${names.join(', ')}` : 'Contact card';
        }
        case 'unsupported':
            return 'Unsupported message';
        default:
            return incoming.mediaId ? `[${incoming.messageType}: ${incoming.mediaMimeType || 'media'}]` : '';
    }
}

interface MetaWebhookMessage {
    from?: string;
    id?: string;
    type?: string;
    text?: {
        body?: string;
    };
    button?: {
        payload?: string;
        text?: string;
    };
    interactive?: {
        type?: 'button_reply' | 'list_reply';
        button_reply?: {
            id?: string;
            title?: string;
        };
        list_reply?: {
            id?: string;
            title?: string;
            description?: string;
        };
    };
    image?: {
        id?: string;
        mime_type?: string;
        caption?: string;
        sha256?: string;
    };
    document?: {
        id?: string;
        mime_type?: string;
        filename?: string;
        caption?: string;
        sha256?: string;
    };
    audio?: { id?: string; mime_type?: string; voice?: boolean };
    video?: { id?: string; mime_type?: string; caption?: string };
    sticker?: { id?: string; mime_type?: string; animated?: boolean };
    location?: {
        latitude?: number;
        longitude?: number;
        name?: string;
        address?: string;
    };
    contacts?: Array<{
        name?: { formatted_name?: string; first_name?: string };
        phones?: Array<{ phone?: string; wa_id?: string }>;
    }>;
    reaction?: { message_id?: string; emoji?: string };
}

/** Media types we download from Meta and mirror into S3. */
const DOWNLOADABLE_MEDIA_TYPES = new Set(['image', 'document', 'audio', 'video', 'sticker']);

const WEBHOOK_VERIFY_TOKEN = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord | null => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return null;
    }
    return value as UnknownRecord;
};

const extractIncomingMessages = (payload: unknown): IncomingWhatsappMessage[] => {
    const collected: IncomingWhatsappMessage[] = [];
    const payloadRecord = asRecord(payload);
    const entries = payloadRecord && Array.isArray(payloadRecord.entry) ? payloadRecord.entry : [];

    for (const entry of entries) {
        const entryRecord = asRecord(entry);
        const changes = entryRecord && Array.isArray(entryRecord.changes) ? entryRecord.changes : [];
        for (const change of changes) {
            const changeRecord = asRecord(change);
            const valueRecord = asRecord(changeRecord?.value);
            const messages = valueRecord && Array.isArray(valueRecord.messages)
                ? (valueRecord.messages as MetaWebhookMessage[])
                : [];

            // Build a wa_id → profile.name map from the contacts array Meta sends alongside messages
            const contactNameByWaId = new Map<string, string>();
            const contacts = valueRecord && Array.isArray(valueRecord.contacts) ? valueRecord.contacts : [];
            for (const contact of contacts) {
                const c = asRecord(contact);
                const waId = typeof c?.wa_id === 'string' ? c.wa_id : null;
                const profile = asRecord(c?.profile);
                const name = typeof profile?.name === 'string' ? profile.name.trim() : null;
                if (waId && name) contactNameByWaId.set(waId, name);
            }

            for (const message of messages) {
                if (!message.from) {
                    continue;
                }

                const incoming: IncomingWhatsappMessage = {
                    from: message.from,
                    senderName: contactNameByWaId.get(message.from) || undefined,
                    messageId: message.id,
                    messageType: message.type,
                };

                if (message.type === 'text') {
                    incoming.text = message.text?.body || '';
                } else if (message.type === 'button') {
                    incoming.text = message.button?.text || '';
                    incoming.interactiveReplyId = message.button?.payload;
                    incoming.interactiveReplyTitle = message.button?.text;
                } else if (message.type === 'interactive') {
                    incoming.interactiveReplyId =
                        message.interactive?.button_reply?.id || message.interactive?.list_reply?.id;
                    incoming.interactiveReplyTitle =
                        message.interactive?.button_reply?.title || message.interactive?.list_reply?.title;
                    incoming.text =
                        message.interactive?.button_reply?.title ||
                        message.interactive?.list_reply?.title ||
                        '';
                } else if (message.type === 'image') {
                    incoming.mediaId = message.image?.id;
                    incoming.mediaMimeType = message.image?.mime_type;
                    incoming.mediaCaption = message.image?.caption;
                } else if (message.type === 'document') {
                    incoming.mediaId = message.document?.id;
                    incoming.mediaMimeType = message.document?.mime_type;
                    incoming.mediaCaption = message.document?.caption || message.document?.filename;
                    incoming.mediaFilename = message.document?.filename;
                } else if (message.type === 'audio') {
                    incoming.mediaId = message.audio?.id;
                    incoming.mediaMimeType = message.audio?.mime_type;
                    incoming.isVoiceNote = Boolean(message.audio?.voice);
                } else if (message.type === 'video') {
                    incoming.mediaId = message.video?.id;
                    incoming.mediaMimeType = message.video?.mime_type;
                    incoming.mediaCaption = message.video?.caption;
                } else if (message.type === 'sticker') {
                    incoming.mediaId = message.sticker?.id;
                    incoming.mediaMimeType = message.sticker?.mime_type;
                } else if (message.type === 'location') {
                    const loc = message.location;
                    if (typeof loc?.latitude === 'number' && typeof loc?.longitude === 'number') {
                        incoming.location = {
                            latitude: loc.latitude,
                            longitude: loc.longitude,
                            name: loc.name,
                            address: loc.address,
                        };
                    }
                } else if (message.type === 'contacts') {
                    incoming.contacts = (message.contacts ?? []).map((contact) => ({
                        name: contact.name?.formatted_name || contact.name?.first_name || undefined,
                        phones: (contact.phones ?? [])
                            .map((p) => p.phone)
                            .filter((p): p is string => Boolean(p)),
                    }));
                } else if (message.type === 'reaction') {
                    incoming.reactionEmoji = message.reaction?.emoji;
                    incoming.reactionToMessageId = message.reaction?.message_id;
                    incoming.text = message.reaction?.emoji || '';
                }

                collected.push(incoming);
            }
        }
    }

    return collected;
};

interface MetaWebhookStatusError {
    code?: number;
    title?: string;
    message?: string;
    error_data?: { details?: string; messaging_product?: string };
}

interface MetaWebhookStatus {
    id?: string;
    status?: string;
    recipient_id?: string;
    errors?: MetaWebhookStatusError[];
}

const extractStatusUpdates = (payload: unknown): MetaWebhookStatus[] => {
    const collected: MetaWebhookStatus[] = [];
    const payloadRecord = asRecord(payload);
    const entries = payloadRecord && Array.isArray(payloadRecord.entry) ? payloadRecord.entry : [];

    for (const entry of entries) {
        const entryRecord = asRecord(entry);
        const changes = entryRecord && Array.isArray(entryRecord.changes) ? entryRecord.changes : [];
        for (const change of changes) {
            const changeRecord = asRecord(change);
            const valueRecord = asRecord(changeRecord?.value);
            const statuses =
                valueRecord && Array.isArray(valueRecord.statuses)
                    ? (valueRecord.statuses as MetaWebhookStatus[])
                    : [];
            for (const s of statuses) {
                if (s?.id && s?.status) {
                    collected.push(s);
                }
            }
        }
    }

    return collected;
};

export async function GET(req: NextRequest) {
    const mode = req.nextUrl.searchParams.get('hub.mode');
    const token = req.nextUrl.searchParams.get('hub.verify_token');
    const challenge = req.nextUrl.searchParams.get('hub.challenge');

    if (mode === 'subscribe' && token && WEBHOOK_VERIFY_TOKEN && token === WEBHOOK_VERIFY_TOKEN) {
        return new NextResponse(challenge || '', { status: 200 });
    }

    return NextResponse.json({ error: 'Webhook verification failed' }, { status: 403 });
}

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const statusUpdates = extractStatusUpdates(body);
        for (const s of statusUpdates) {
            if (s.id && s.status) {
                await applyWhatsAppDeliveryStatus(s.id, s.status, {
                    recipientId: s.recipient_id,
                    errors: s.errors,
                });
            }
        }

        const incomingMessages = extractIncomingMessages(body);

        for (const incoming of incomingMessages) {
            try {
                let mediaUrl: string | undefined;
                if (incoming.mediaId && DOWNLOADABLE_MEDIA_TYPES.has(incoming.messageType ?? '')) {
                    mediaUrl =
                        (await persistInboundMediaToS3(
                            incoming.mediaId,
                            incoming.mediaMimeType,
                            incoming.mediaFilename,
                        )) || undefined;
                }

                const contentText =
                    incoming.text ||
                    incoming.interactiveReplyTitle ||
                    incoming.mediaCaption ||
                    describeInboundMessage(incoming);

                await logInboundWhatsAppMessage({
                    from: incoming.from,
                    senderName: incoming.senderName,
                    messageId: incoming.messageId,
                    messageType: incoming.messageType,
                    contentText,
                    mediaUrl,
                    payload: incoming,
                });
                await handleInboundJourneyMessage(incoming);
            } catch (error) {
                logAppError('whatsapp.webhook.message', error, { incoming });
            }
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        logAppError('whatsapp.webhook.POST', error);
        return NextResponse.json({ error: 'Invalid webhook payload' }, { status: 400 });
    }
}

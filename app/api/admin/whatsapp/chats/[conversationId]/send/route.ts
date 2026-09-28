import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';
import { buildMultipleChoiceText, parseAdminChoice, adminChoiceButtonId } from '@/lib/whatsapp/adminChoice';
import {
    sendWhatsAppDocumentMessage,
    sendWhatsAppImageMessage,
    sendWhatsAppListMessage,
    sendWhatsAppReplyButtons,
    sendWhatsAppTextMessage,
} from '@/lib/whatsapp/sendWhatsapp';

const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const DOCUMENT_MIME_TYPES = new Set(['application/pdf']);

function isPublicHttpUrl(value: string): boolean {
    try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
        return false;
    }
}

function resolveMediaKind(mediaType: string, mimeType: string, filename: string): 'image' | 'document' | null {
    const normalizedType = mediaType.trim().toLowerCase();
    if (normalizedType === 'image' || normalizedType === 'document') {
        return normalizedType;
    }

    const mime = mimeType.trim().toLowerCase();
    if (IMAGE_MIME_TYPES.has(mime)) return 'image';
    if (DOCUMENT_MIME_TYPES.has(mime)) return 'document';

    if (/\.(jpe?g|png|webp)$/i.test(filename)) return 'image';
    if (/\.pdf$/i.test(filename)) return 'document';
    return null;
}

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ conversationId: string }> }
) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { conversationId } = await params;
    if (!conversationId) {
        return NextResponse.json({ error: 'Conversation id is required' }, { status: 400 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const message = String((body as { message?: unknown }).message ?? '').trim();
    const mediaUrl = String((body as { mediaUrl?: unknown }).mediaUrl ?? '').trim();
    const mediaType = String((body as { mediaType?: unknown }).mediaType ?? '').trim();
    const mimeType = String((body as { mimeType?: unknown }).mimeType ?? '').trim();
    const filename = String((body as { filename?: unknown }).filename ?? '').trim();
    const choiceInput = (body as { choice?: unknown }).choice;

    if (choiceInput && mediaUrl) {
        return NextResponse.json({ error: 'Choices cannot be sent with an attachment' }, { status: 400 });
    }

    const parsedChoice = choiceInput ? parseAdminChoice(choiceInput) : null;
    if (parsedChoice && !parsedChoice.ok) {
        return NextResponse.json({ error: parsedChoice.error }, { status: 400 });
    }
    if (parsedChoice?.ok && !message) {
        return NextResponse.json({ error: 'A message is required when sending choices' }, { status: 400 });
    }

    if (!message && !mediaUrl) {
        return NextResponse.json({ error: 'Message or attachment is required' }, { status: 400 });
    }
    if (message.length > 1024) {
        return NextResponse.json({ error: 'Message too long (max 1024 chars)' }, { status: 400 });
    }

    const conversation = await prisma.whatsAppConversation.findUnique({
        where: { id: conversationId },
        select: { waPhoneNumber: true },
    });
    if (!conversation) {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const sendOptions = {
        bypassAutomationPause: true as const,
        source: 'ADMIN_CHAT' as const,
    };

    if (parsedChoice?.ok) {
        const { mode, options } = parsedChoice.choice;
        if (mode === 'multiple' && buildMultipleChoiceText(message, options).length > 1024) {
            return NextResponse.json(
                { error: 'Message plus options is too long (max 1024 characters)' },
                { status: 400 }
            );
        }
        const buttons = options.map((title, index) => ({
            id: adminChoiceButtonId(index),
            title,
        }));
        const result =
            mode === 'multiple'
                ? await sendWhatsAppTextMessage(
                      conversation.waPhoneNumber,
                      buildMultipleChoiceText(message, options),
                      false,
                      sendOptions
                  )
                : options.length <= 3
                  ? await sendWhatsAppReplyButtons(
                        conversation.waPhoneNumber,
                        message,
                        buttons,
                        'Tap one option',
                        sendOptions
                    )
                  : await sendWhatsAppListMessage(conversation.waPhoneNumber, {
                        bodyText: message,
                        footerText: 'Tap one option',
                        buttonText: 'Choose',
                        sections: [{ rows: buttons }],
                        bypassAutomationPause: true,
                        source: 'ADMIN_CHAT',
                    });

        if (!result.success) {
            return NextResponse.json(
                { error: 'Failed to send choices', detail: result.error },
                { status: 500 }
            );
        }
        return NextResponse.json({ success: true, messageId: result.messageId, choice: mode });
    }

    if (!mediaUrl) {
        const result = await sendWhatsAppTextMessage(conversation.waPhoneNumber, message, false, sendOptions);
        if (!result.success) {
            return NextResponse.json(
                { error: 'Failed to send message', detail: result.error },
                { status: 500 }
            );
        }
        return NextResponse.json({ success: true, messageId: result.messageId });
    }

    if (!isPublicHttpUrl(mediaUrl)) {
        return NextResponse.json({ error: 'mediaUrl must be a public http(s) URL' }, { status: 400 });
    }

    const kind = resolveMediaKind(mediaType, mimeType, filename);
    if (!kind) {
        return NextResponse.json(
            { error: 'Unsupported attachment. Allowed: JPEG/PNG/WebP images and PDF documents.' },
            { status: 400 }
        );
    }

    const caption = message || undefined;
    const result =
        kind === 'image'
            ? await sendWhatsAppImageMessage(conversation.waPhoneNumber, mediaUrl, caption, sendOptions)
            : await sendWhatsAppDocumentMessage(
                  conversation.waPhoneNumber,
                  mediaUrl,
                  {
                      filename: filename || 'document.pdf',
                      caption,
                  },
                  sendOptions
              );

    if (!result.success) {
        return NextResponse.json(
            { error: 'Failed to send attachment', detail: result.error },
            { status: 500 }
        );
    }

    return NextResponse.json({ success: true, messageId: result.messageId, mediaType: kind });
}

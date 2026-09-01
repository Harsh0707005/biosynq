import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';
import { publishWhatsAppEvent } from '@/lib/whatsapp/realtime';

export async function GET(
    _req: NextRequest,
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

    let conversation:
        | {
              id: string;
              waPhoneNumber: string;
              user: { id: string; name: string; phoneNumber: string } | null;
              messages?: Array<{
                  id: string;
                  direction: string;
                  messageType: string;
                  contentText: string | null;
                  templateName: string | null;
                  templateLanguage: string | null;
                  mediaUrl: string | null;
                  status: string;
                  errorText: string | null;
                  rawPayload: unknown;
                  createdAt: Date;
              }>;
              context?: unknown;
          }
        | null = null;

    try {
        conversation = await prisma.whatsAppConversation.findUnique({
            where: { id: conversationId },
            select: {
                id: true,
                waPhoneNumber: true,
                user: { select: { id: true, name: true, phoneNumber: true } },
                messages: {
                    orderBy: { createdAt: 'asc' },
                    take: 500,
                    select: {
                        id: true,
                        direction: true,
                        messageType: true,
                        contentText: true,
                        templateName: true,
                        templateLanguage: true,
                        mediaUrl: true,
                        status: true,
                        errorText: true,
                        rawPayload: true,
                        createdAt: true,
                    },
                },
            },
        });
    } catch {
        // Fallback for stale Prisma Client before regeneration/migration.
        const fallback = await prisma.whatsAppConversation.findUnique({
            where: { id: conversationId },
            select: {
                id: true,
                waPhoneNumber: true,
                context: true,
                user: { select: { id: true, name: true, phoneNumber: true } },
            },
        });

        if (fallback) {
            const contextEntries = Array.isArray(fallback.context)
                ? (fallback.context as Array<{ role?: string; text?: string; at?: string }>)
                : [];
            conversation = {
                id: fallback.id,
                waPhoneNumber: fallback.waPhoneNumber,
                user: fallback.user,
                messages: contextEntries.map((entry, idx) => ({
                    id: `context-${idx}`,
                    direction: entry.role === 'assistant' ? 'OUTBOUND' : 'INBOUND',
                    messageType: 'text',
                    contentText: entry.text || '',
                    templateName: null,
                    templateLanguage: null,
                    mediaUrl: null,
                    status: 'SENT',
                    errorText: null,
                    rawPayload: null,
                    createdAt: entry.at ? new Date(entry.at) : new Date(0),
                })),
            };
        }
    }

    if (!conversation) {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const messages = conversation.messages ?? [];
    const latestMessage = messages.length > 0 ? messages[messages.length - 1] : null;
    let adminLastReadMessageId: string | null = null;
    if (latestMessage) {
        try {
            await prisma.whatsAppConversation.update({
                where: { id: conversationId },
                data: { adminLastReadMessageId: latestMessage.id },
            });
            adminLastReadMessageId = latestMessage.id;
        } catch {
            // Column may not exist until migration is applied on prod.
        }
    }

    return NextResponse.json({
        conversation: {
            ...conversation,
            adminLastReadMessageId,
        },
    });
}

export async function DELETE(
    _req: NextRequest,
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

    const existing = await prisma.whatsAppConversation.findUnique({
        where: { id: conversationId },
        select: { id: true },
    });
    if (!existing) {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const result = await prisma.whatsAppMessage.deleteMany({
        where: { conversationId },
    });

    await prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
    });

    publishWhatsAppEvent({
        type: 'message.logged',
        conversationId,
        at: new Date().toISOString(),
    });

    return NextResponse.json({ deletedCount: result.count });
}

import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';
import { sendWhatsAppTextMessage } from '@/lib/whatsapp/sendWhatsapp';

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

    const body = await req.json();
    const message = String(body?.message ?? '').trim();
    if (!message) {
        return NextResponse.json({ error: 'Message is required' }, { status: 400 });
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

    const result = await sendWhatsAppTextMessage(conversation.waPhoneNumber, message, false, {
        bypassAutomationPause: true,
        source: 'ADMIN_CHAT',
    });
    if (!result.success) {
        return NextResponse.json(
            { error: 'Failed to send message', detail: result.error },
            { status: 500 }
        );
    }

    return NextResponse.json({ success: true, messageId: result.messageId });
}

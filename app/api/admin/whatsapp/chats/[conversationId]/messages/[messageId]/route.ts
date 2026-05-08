import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';
import { publishWhatsAppEvent } from '@/lib/whatsapp/realtime';

export async function DELETE(
    _req: NextRequest,
    { params }: { params: Promise<{ conversationId: string; messageId: string }> }
) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { conversationId, messageId } = await params;
    if (!conversationId || !messageId) {
        return NextResponse.json({ error: 'Conversation id and message id are required' }, { status: 400 });
    }

    const message = await prisma.whatsAppMessage.findFirst({
        where: { id: messageId, conversationId },
        select: { id: true },
    });
    if (!message) {
        return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    await prisma.whatsAppMessage.delete({
        where: { id: messageId },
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

    return NextResponse.json({ ok: true });
}

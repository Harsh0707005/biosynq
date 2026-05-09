import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { prisma } from '@/lib/prisma/db';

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

    const deleted = await prisma.whatsAppConversation.deleteMany({
        where: { id: conversationId },
    });

    if (deleted.count === 0) {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
}

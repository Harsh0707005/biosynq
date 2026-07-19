import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { markAdminChatActive, markAdminChatInactive } from '@/lib/whatsapp/adminPresence';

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

    const body = await req.json().catch(() => ({}));
    const ttlMs = Number(body?.ttlMs) > 0 ? Number(body.ttlMs) : 45000;

    try {
        await markAdminChatActive(conversationId, ttlMs);
        return NextResponse.json({ success: true, pausedUntilMs: ttlMs });
    } catch {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }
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

    await markAdminChatInactive(conversationId);
    return NextResponse.json({ success: true });
}

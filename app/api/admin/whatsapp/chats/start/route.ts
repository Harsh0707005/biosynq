import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { ensureWhatsAppConversation } from '@/lib/whatsapp/ensureWhatsAppConversation';

export async function POST(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const rawPhone = String(body?.phone ?? '').trim();
    const rawName = String(body?.name ?? '').trim();

    const result = await ensureWhatsAppConversation(rawPhone, rawName || undefined);
    if (!result.ok) {
        return NextResponse.json({ error: result.error === 'Invalid phone number' ? 'Please enter a valid phone number' : result.error }, { status: 400 });
    }

    return NextResponse.json({ conversationId: result.conversationId, waPhoneNumber: result.waPhoneNumber });
}

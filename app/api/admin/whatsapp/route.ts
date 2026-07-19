import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { sendWhatsAppTextMessage } from '@/lib/whatsapp/sendWhatsapp';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

export async function POST(req: NextRequest) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { phone, message } = await req.json();
    if (!phone || !message?.trim()) {
        return NextResponse.json({ error: 'phone and message are required' }, { status: 400 });
    }
    if (message.length > 1024) {
        return NextResponse.json({ error: 'Message too long (max 1024 chars)' }, { status: 400 });
    }

    const result = await sendWhatsAppTextMessage(phone, message.trim(), false, {
        bypassAutomationPause: true,
    });

    if (!result.success) {
        return NextResponse.json({ error: 'Failed to send WhatsApp message', detail: result.error }, { status: 500 });
    }

    return NextResponse.json({ success: true, messageId: result.messageId });
}

import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';

export async function POST(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const to = String(body?.to ?? '').trim();
    const templateName = String(body?.templateName ?? '').trim();
    const components = Array.isArray(body?.components) ? body.components : undefined;
    const languageCode = String(body?.languageCode ?? 'en_US').trim() || 'en_US';

    if (!to) {
        return NextResponse.json({ error: 'Recipient phone number is required' }, { status: 400 });
    }
    if (!templateName) {
        return NextResponse.json({ error: 'Template name is required' }, { status: 400 });
    }

    const result = await sendWhatsAppTemplateMessage(to, {
        templateName,
        languageCode,
        components,
    });

    if (!result.success) {
        return NextResponse.json(
            { error: 'Failed to send WhatsApp template', detail: result.error },
            { status: 500 }
        );
    }

    return NextResponse.json({ success: true, messageId: result.messageId });
}

import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';

function formatSendError(err: unknown): string {
    if (err == null) return 'unknown';
    if (typeof err === 'string') return err;
    try {
        return JSON.stringify(err);
    } catch {
        return String(err);
    }
}

function parseRecipients(body: { to?: unknown }): string[] {
    const raw = body?.to;
    if (Array.isArray(raw)) {
        const list = raw.map((x) => String(x ?? '').trim()).filter(Boolean);
        return [...new Set(list)];
    }
    const single = String(raw ?? '').trim();
    return single ? [single] : [];
}

export async function POST(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const recipients = parseRecipients(body);
    const templateName = String(body?.templateName ?? '').trim();
    const components = Array.isArray(body?.components) ? body.components : undefined;
    const languageCode = String(body?.languageCode ?? 'en_US').trim() || 'en_US';

    if (!recipients.length) {
        return NextResponse.json({ error: 'Recipient phone number is required' }, { status: 400 });
    }
    if (!templateName) {
        return NextResponse.json({ error: 'Template name is required' }, { status: 400 });
    }

    type SendRow = { to: string; success: boolean; messageId?: string; error?: string };
    const results: SendRow[] = [];

    for (const to of recipients) {
        const result = await sendWhatsAppTemplateMessage(to, {
            templateName,
            languageCode,
            components,
        });
        results.push({
            to,
            success: result.success,
            messageId: result.messageId,
            error: result.success ? undefined : formatSendError(result.error),
        });
    }

    const ok = results.filter((r) => r.success);
    const failed = results.filter((r) => !r.success);

    if (failed.length === results.length) {
        return NextResponse.json(
            {
                error: 'Failed to send WhatsApp template',
                detail: failed.map((f) => `${f.to}: ${f.error || 'unknown'}`).join('; '),
                results,
            },
            { status: 500 }
        );
    }

    return NextResponse.json({
        success: true,
        messageId: ok[0]?.messageId,
        results,
    });
}

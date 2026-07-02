import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { getOrCreateConversationByPhone } from '@/lib/whatsapp/journey/getOrCreateConversationByPhone';
import { recordAutomationEvent } from '@/lib/whatsapp/journey/automationEvents';

// Anchors the 4h "still haven't started" nudge (questionnaire_blood_test1) in
// lib/whatsapp/journey/triggers/foundersFollowUp.ts.
const FOUNDERS_TEMPLATE_NAMES = ['founders_video', 'founders_image'];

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
    const templateName = String(body?.templateName ?? '').trim();
    const languageCode = String(body?.languageCode ?? 'en_US').trim() || 'en_US';

    if (!templateName) {
        return NextResponse.json({ error: 'Template name is required' }, { status: 400 });
    }

    // perRecipient mode: [{to, components?}] — each recipient gets their own component values
    type PerRecipientItem = { to: string; components?: unknown };
    const perRecipient: PerRecipientItem[] | null = Array.isArray(body?.perRecipient)
        ? (body.perRecipient as PerRecipientItem[])
        : null;

    // Build send list: either perRecipient array or classic to + shared components
    type SendItem = { to: string; components: unknown };
    let sendList: SendItem[];

    if (perRecipient && perRecipient.length > 0) {
        sendList = perRecipient
            .map((r) => ({ to: String(r.to ?? '').trim(), components: r.components ?? undefined }))
            .filter((r) => r.to);
    } else {
        const recipients = parseRecipients(body);
        const components = Array.isArray(body?.components) ? body.components : undefined;
        if (!recipients.length) {
            return NextResponse.json({ error: 'Recipient phone number is required' }, { status: 400 });
        }
        sendList = recipients.map((to) => ({ to, components }));
    }

    if (!sendList.length) {
        return NextResponse.json({ error: 'Recipient phone number is required' }, { status: 400 });
    }

    type SendRow = { to: string; success: boolean; messageId?: string; error?: string };
    const results: SendRow[] = [];

    for (const item of sendList) {
        const result = await sendWhatsAppTemplateMessage(item.to, {
            templateName,
            languageCode,
            components: Array.isArray(item.components) ? item.components : undefined,
        });
        results.push({
            to: item.to,
            success: result.success,
            messageId: result.messageId,
            error: result.success ? undefined : formatSendError(result.error),
        });
    }

    const ok = results.filter((r) => r.success);
    const failed = results.filter((r) => !r.success);

    if (FOUNDERS_TEMPLATE_NAMES.includes(templateName) && ok.length > 0) {
        Promise.allSettled(
            ok.map(async (r) => {
                const { id: conversationId } = await getOrCreateConversationByPhone(r.to);
                await recordAutomationEvent(conversationId, 'founders_template_sent');
            }),
        ).catch((err) => console.error('[send-template] failed to mark founders_template_sent:', err));
    }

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

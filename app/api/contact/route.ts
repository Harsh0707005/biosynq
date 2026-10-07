import { NextRequest, NextResponse } from 'next/server';
import { sendEmail } from '@/lib/email/resend';
import { escapeHtml } from '@/lib/email/brandedLayout';
import {
    CONTACT_INQUIRY_TYPES,
    isRateLimited,
    validateContactMessage,
} from '@/lib/contact/contactMessage';

const INBOX = 'info@uveraa.com';

/** Messages from the contact page, forwarded to the team with the sender as the reply address. */
export async function POST(req: NextRequest) {
    try {
        const body = await req.json().catch(() => ({}));

        // A field real people never see. Anything that fills it is a bot, and is told it worked.
        if (typeof body.website === 'string' && body.website.trim()) {
            return NextResponse.json({ success: true });
        }

        const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
        if (isRateLimited(`contact:${ip}`)) {
            return NextResponse.json(
                { error: 'You have sent a few messages already. Please wait a few minutes, or message us on WhatsApp.' },
                { status: 429 },
            );
        }

        const input = {
            name: String(body.name ?? ''),
            email: String(body.email ?? ''),
            phone: String(body.phone ?? ''),
            inquiryType: String(body.inquiryType ?? ''),
            subject: String(body.subject ?? ''),
            message: String(body.message ?? ''),
        };
        const problem = validateContactMessage(input);
        if (problem) return NextResponse.json({ error: problem }, { status: 400 });

        const topic =
            CONTACT_INQUIRY_TYPES.find((t) => t.value === input.inquiryType)?.label ?? input.inquiryType;
        const rows: Array<[string, string]> = [
            ['Name', input.name.trim()],
            ['Email', input.email.trim()],
            ['Phone', input.phone.trim() || '—'],
            ['About', topic],
        ];

        await sendEmail({
            to: INBOX,
            replyTo: input.email.trim(),
            subject: `[Contact] ${topic}: ${input.subject.trim()}`,
            text:
                rows.map(([k, v]) => `${k}: ${v}`).join('\n') + `\n\n${input.message.trim()}`,
            html: `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px;">${rows
                .map(
                    ([k, v]) =>
                        `<tr><td style="padding:4px 14px 4px 0;color:#666;">${escapeHtml(k)}</td><td style="padding:4px 0;"><strong>${escapeHtml(v)}</strong></td></tr>`,
                )
                .join('')}</table><p style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;white-space:pre-wrap;margin-top:18px;">${escapeHtml(input.message.trim())}</p>`,
            templateKey: 'contact_form',
            messageType: 'adminAlert',
            meta: { inquiryType: input.inquiryType },
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('[contact]', error);
        return NextResponse.json(
            { error: 'We could not send that just now. Please message us on WhatsApp instead.' },
            { status: 500 },
        );
    }
}

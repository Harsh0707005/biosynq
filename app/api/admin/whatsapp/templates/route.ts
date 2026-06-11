import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { createWhatsAppTemplate, listWhatsAppTemplates } from '@/lib/whatsapp/templates';

const TEMPLATE_NAME_REGEX = /^[a-z0-9_]+$/;
const LANGUAGE_CODE_REGEX = /^[a-z]{2}_[A-Z]{2}$/;

export async function GET() {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const result = await listWhatsAppTemplates();
    if (!result.success) {
        return NextResponse.json(
            { error: 'Failed to fetch WhatsApp templates', detail: result.error },
            { status: 500 }
        );
    }

    return NextResponse.json({ templates: result.templates ?? [] });
}

export async function POST(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const name = String(body?.name ?? '').trim();
    const category = String(body?.category ?? '').trim().toUpperCase();
    const language = String(body?.language ?? '').trim() || 'en_US';
    const allowCategoryChange = Boolean(body?.allowCategoryChange);
    const components = Array.isArray(body?.components) ? body.components : [];

    if (!name || !TEMPLATE_NAME_REGEX.test(name)) {
        return NextResponse.json(
            { error: 'Template name is required and must contain only lowercase letters, numbers, and underscores' },
            { status: 400 }
        );
    }

    if (!['MARKETING', 'UTILITY', 'AUTHENTICATION'].includes(category)) {
        return NextResponse.json(
            { error: 'Category must be one of MARKETING, UTILITY, AUTHENTICATION' },
            { status: 400 }
        );
    }

    if (!LANGUAGE_CODE_REGEX.test(language)) {
        return NextResponse.json({ error: 'Language must be in locale format like en_US' }, { status: 400 });
    }

    if (!components.length) {
        return NextResponse.json({ error: 'At least one component is required' }, { status: 400 });
    }

    const result = await createWhatsAppTemplate({
        name,
        category: category as 'MARKETING' | 'UTILITY' | 'AUTHENTICATION',
        language,
        allowCategoryChange,
        components,
    });

    if (!result.success) {
        console.error('[whatsapp/templates] Meta create error (full):', JSON.stringify(result.error, null, 2));
        const metaErr = result.error as Record<string, unknown> | null | undefined;
        const inner = metaErr?.error as Record<string, unknown> | null | undefined;
        const metaMsg = typeof inner?.message === 'string' ? inner.message
            : typeof metaErr?.message === 'string' ? metaErr.message
            : null;
        const userMsg = typeof inner?.error_user_msg === 'string' ? inner.error_user_msg : null;
        const metaDetails = typeof (inner?.error_data as Record<string, unknown>)?.details === 'string'
            ? (inner?.error_data as Record<string, unknown>).details as string
            : null;
        const errorText = [userMsg ?? metaMsg, metaDetails].filter(Boolean).join(' — ') || 'Failed to create template';
        return NextResponse.json(
            { error: `Failed to create template: ${errorText}`, detail: result.error },
            { status: 500 }
        );
    }

    return NextResponse.json({ success: true, template: result.template });
}

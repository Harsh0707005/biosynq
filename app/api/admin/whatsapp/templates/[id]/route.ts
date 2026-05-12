import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import {
    deleteWhatsAppTemplate,
    getWhatsAppTemplateById,
    updateWhatsAppTemplate,
} from '@/lib/whatsapp/templates';

function metaErrorMessage(detail: unknown, fallback: string): string {
    if (detail && typeof detail === 'object' && 'error' in detail) {
        const err = (detail as { error?: { message?: string; error_user_msg?: string } }).error;
        const msg = err?.error_user_msg || err?.message;
        if (typeof msg === 'string' && msg.trim()) return msg.trim();
    }
    if (detail && typeof detail === 'object' && 'message' in detail) {
        const msg = (detail as { message?: unknown }).message;
        if (typeof msg === 'string' && msg.trim()) return msg.trim();
    }
    if (detail instanceof Error && detail.message) return detail.message;
    return fallback;
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const hsmId = decodeURIComponent(id ?? '').trim();
    if (!hsmId) {
        return NextResponse.json({ error: 'Template ID is required' }, { status: 400 });
    }

    const result = await getWhatsAppTemplateById(hsmId);
    if (!result.success) {
        const upstream =
            typeof result.httpStatus === 'number' && result.httpStatus >= 400 && result.httpStatus < 600
                ? result.httpStatus
                : 502;
        return NextResponse.json(
            { error: metaErrorMessage(result.error, 'Failed to fetch template'), detail: result.error },
            { status: upstream }
        );
    }

    return NextResponse.json({ template: result.template });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const hsmId = decodeURIComponent(id ?? '').trim();
    if (!hsmId) {
        return NextResponse.json({ error: 'Template ID is required' }, { status: 400 });
    }

    const body = await req.json();
    const category = String(body?.category ?? '').trim().toUpperCase();
    const components = Array.isArray(body?.components) ? body.components : [];

    if (!['MARKETING', 'UTILITY', 'AUTHENTICATION'].includes(category)) {
        return NextResponse.json(
            { error: 'Category must be one of MARKETING, UTILITY, AUTHENTICATION' },
            { status: 400 }
        );
    }

    if (!components.length) {
        return NextResponse.json({ error: 'At least one component is required' }, { status: 400 });
    }

    const result = await updateWhatsAppTemplate(hsmId, {
        category: category as 'MARKETING' | 'UTILITY' | 'AUTHENTICATION',
        components,
    });

    if (!result.success) {
        const upstream =
            typeof result.httpStatus === 'number' && result.httpStatus >= 400 && result.httpStatus < 600
                ? result.httpStatus
                : 502;
        return NextResponse.json(
            { error: metaErrorMessage(result.error, 'Failed to update template'), detail: result.error },
            { status: upstream }
        );
    }

    return NextResponse.json({ success: true, template: result.template });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const hsmId = decodeURIComponent(id ?? '').trim();
    if (!hsmId) {
        return NextResponse.json({ error: 'Template ID is required' }, { status: 400 });
    }

    const name = req.nextUrl.searchParams.get('name')?.trim() ?? '';

    const result = await deleteWhatsAppTemplate({ hsmId, name: name || undefined });
    if (!result.success) {
        const upstream =
            typeof result.httpStatus === 'number' && result.httpStatus >= 400 && result.httpStatus < 600
                ? result.httpStatus
                : 502;
        return NextResponse.json(
            { error: metaErrorMessage(result.error, 'Failed to delete template'), detail: result.error },
            { status: upstream }
        );
    }

    return NextResponse.json({ success: true });
}

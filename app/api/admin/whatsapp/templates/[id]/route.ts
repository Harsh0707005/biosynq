import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { deleteWhatsAppTemplate } from '@/lib/whatsapp/templates';

function metaErrorMessage(detail: unknown): string {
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
    return 'Failed to delete template';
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
            { error: metaErrorMessage(result.error), detail: result.error },
            { status: upstream }
        );
    }

    return NextResponse.json({ success: true });
}

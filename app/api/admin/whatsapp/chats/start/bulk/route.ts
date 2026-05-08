import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { ensureWhatsAppConversation } from '@/lib/whatsapp/ensureWhatsAppConversation';

type RowInput = { name?: string; phone: string };

export async function POST(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const users = body?.users as unknown;
    if (!Array.isArray(users) || users.length === 0) {
        return NextResponse.json({ error: 'Provide a non-empty users array' }, { status: 400 });
    }
    if (users.length > 500) {
        return NextResponse.json({ error: 'Too many rows (max 500 per request)' }, { status: 400 });
    }

    const results: Array<{
        index: number;
        phone?: string;
        conversationId?: string;
        waPhoneNumber?: string;
        status: 'created' | 'existing' | 'skipped' | 'error';
        error?: string;
    }> = [];

    for (let i = 0; i < users.length; i++) {
        const row = users[i] as RowInput;
        const rawPhone = typeof row?.phone === 'string' ? row.phone.trim() : '';
        const rawName = typeof row?.name === 'string' ? row.name.trim() : '';

        if (!rawPhone) {
            results.push({ index: i, status: 'skipped', error: 'Missing phone' });
            continue;
        }

        const outcome = await ensureWhatsAppConversation(rawPhone, rawName || undefined);
        if (!outcome.ok) {
            results.push({ index: i, status: 'error', error: outcome.error });
            continue;
        }

        results.push({
            index: i,
            phone: outcome.waPhoneNumber,
            conversationId: outcome.conversationId,
            waPhoneNumber: outcome.waPhoneNumber,
            status: outcome.existed ? 'existing' : 'created',
        });
    }

    const summary = {
        total: results.length,
        created: results.filter((r) => r.status === 'created').length,
        existing: results.filter((r) => r.status === 'existing').length,
        skipped: results.filter((r) => r.status === 'skipped').length,
        errors: results.filter((r) => r.status === 'error').length,
    };

    return NextResponse.json({ results, summary });
}

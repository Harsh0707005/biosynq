import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import {
    isAdminOpenableEntity,
    markEntityOpened,
} from '@/lib/admin/markOpened';

/**
 * Idempotent: mark an admin entity as opened/viewed.
 * POST { entity: 'ipd'|'waitlist'|'user'|'consultation'|'bloodTest'|'order', id: string }
 */
export async function POST(req: NextRequest) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const entity = body?.entity;
    const id = typeof body?.id === 'string' ? body.id : '';

    if (!isAdminOpenableEntity(entity) || !id) {
        return NextResponse.json(
            { error: 'Invalid body. Expected { entity, id }.' },
            { status: 400 },
        );
    }

    const result = await markEntityOpened(entity, id);
    return NextResponse.json({ ok: true, updated: result.updated });
}

import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { resolveInboxItem } from '@/lib/whatsapp/journey/inbox';

export async function PUT(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const isAuthed = await getAdminSession();
    if (!isAuthed) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const item = await resolveInboxItem(id);
    return NextResponse.json({ item });
}

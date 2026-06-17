import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { runPhase3Tick } from '@/lib/whatsapp/journey/phase3Tick';

export async function GET() {
    const session = await getAdminSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const result = await runPhase3Tick();
    return NextResponse.json({ ok: true, ...result });
}

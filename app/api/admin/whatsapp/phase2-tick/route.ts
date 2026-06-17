import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { runPhase2Tick } from '@/lib/whatsapp/journey/phase2Tick';

export async function GET() {
    const session = await getAdminSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const result = await runPhase2Tick();
    return NextResponse.json({ ok: true, ...result });
}

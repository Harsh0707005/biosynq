import { execFileSync } from 'child_process';
import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
    const admin = await getAdminSession();
    if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const iso = execFileSync('git', ['log', '-1', '--format=%cI'], {
            cwd: process.cwd(),
            encoding: 'utf8',
        }).trim();
        return NextResponse.json({ updatedAt: iso });
    } catch {
        return NextResponse.json({ updatedAt: null });
    }
}

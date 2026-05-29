import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { enqueueStickerGeneration } from '@/lib/ops/stickerGenerationWorker';
import type { StickerSide } from '@/lib/ops/stickerAssets';

function parseSide(raw: unknown): StickerSide | null {
    if (raw === 'front' || raw === 'back') return raw;
    return null;
}

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    let body: { side?: string } = {};
    try {
        body = await req.json();
    } catch {
        body = {};
    }

    const side = parseSide(body.side);
    if (!side) {
        return NextResponse.json({ error: 'side must be "front" or "back"' }, { status: 400 });
    }

    const result = await enqueueStickerGeneration(id, side);
    if (!result.started) {
        return NextResponse.json({ error: result.error ?? 'Could not start generation' }, { status: 400 });
    }

    return NextResponse.json({ success: true, side, status: 'processing' });
}

import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { enqueueStickerGeneration } from '@/lib/ops/stickerGenerationWorker';

export async function POST(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const result = await enqueueStickerGeneration(id);
    if (!result.started) {
        return NextResponse.json({ error: result.error ?? 'Could not start generation' }, { status: 400 });
    }

    return NextResponse.json({ success: true, status: 'processing' });
}

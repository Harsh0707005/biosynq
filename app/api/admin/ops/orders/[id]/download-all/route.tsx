import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { buildWarehousePackZipForOrder } from '@/lib/ops/buildWarehousePackZip';

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const result = await buildWarehousePackZipForOrder(id);
    if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return new NextResponse(result.buffer as unknown as ReadableStream, {
        headers: {
            'Content-Type': 'application/zip',
            'Content-Disposition': `attachment; filename="${result.filename}"`,
        },
    });
}

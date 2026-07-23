import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';

export async function GET(req: NextRequest) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = req.nextUrl;
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(10, parseInt(searchParams.get('limit') || '50', 10)));
    const search = searchParams.get('q')?.trim() ?? '';
    const status = searchParams.get('status') || ''; // 'success' | 'failed'

    const where: Record<string, unknown> = {};
    if (status === 'success') where.success = true;
    if (status === 'failed') where.success = false;
    if (search) {
        where.order = {
            OR: [
                { uvOrderId: { contains: search, mode: 'insensitive' } },
                { user: { name: { contains: search, mode: 'insensitive' } } },
                { user: { phoneNumber: { contains: search } } },
            ],
        };
    }

    const [total, logs] = await Promise.all([
        prisma.rapidShypBookingLog.count({ where }),
        prisma.rapidShypBookingLog.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
            include: {
                order: {
                    select: {
                        id: true,
                        uvOrderId: true,
                        status: true,
                        user: { select: { name: true, phoneNumber: true } },
                    },
                },
            },
        }),
    ]);

    const rows = logs.map((log) => ({
        id: log.id,
        orderId: log.order.id,
        uvOrderId: log.order.uvOrderId,
        orderStatus: log.order.status,
        customerName: log.order.user.name,
        customerPhone: log.order.user.phoneNumber,
        success: log.success,
        httpStatus: log.httpStatus,
        errorMessage: log.errorMessage,
        requestBody: log.requestBody,
        responseBody: log.responseBody,
        createdAt: log.createdAt.toISOString(),
    }));

    return NextResponse.json({ rows, total, page, limit, pages: Math.ceil(total / limit) });
}

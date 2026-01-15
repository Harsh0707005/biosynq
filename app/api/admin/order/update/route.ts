import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

/**
 * Admin API for updating order status
 * This would typically require admin authentication
 * For now, using session - should be enhanced with role-based access
 */
export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // TODO: Add admin role check
        // const user = await prisma.user.findUnique({ where: { id: session.userId } });
        // if (user?.role !== 'admin') {
        //     return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        // }

        const { orderId, status, trackingNumber, labelPrinted } = await req.json();

        if (!orderId || !status) {
            return NextResponse.json({ error: 'Order ID and status are required' }, { status: 400 });
        }

        const updateData: any = {
            status,
            updatedAt: new Date(),
        };

        if (status === 'dispatched') {
            updateData.dispatchedAt = new Date();
            if (trackingNumber) {
                updateData.trackingNumber = trackingNumber;
            }
        }

        if (labelPrinted !== undefined) {
            updateData.labelPrinted = labelPrinted;
            if (labelPrinted) {
                updateData.labelPrintedAt = new Date();
            }
        }

        const order = await prisma.order.update({
            where: { id: orderId },
            data: updateData,
        });

        return NextResponse.json({
            success: true,
            order: {
                id: order.id,
                status: order.status,
                trackingNumber: order.trackingNumber,
                labelPrinted: order.labelPrinted,
            },
        });

    } catch (error) {
        console.error('Order Update Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}


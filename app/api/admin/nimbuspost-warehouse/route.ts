import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import {
    listNimbusPostWarehouses,
    NimbusPostConfigError,
    NimbusPostBookingError,
} from '@/lib/shipping/nimbuspost';

export async function GET() {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const settings = await prisma.nimbusPostWarehouseSettings.findUnique({ where: { id: 'singleton' } });

    let warehouses: Awaited<ReturnType<typeof listNimbusPostWarehouses>> = [];
    let listError: string | null = null;
    try {
        warehouses = await listNimbusPostWarehouses();
    } catch (err) {
        listError =
            err instanceof NimbusPostConfigError || err instanceof NimbusPostBookingError || err instanceof Error
                ? err.message
                : 'Could not list NimbusPost warehouses';
    }

    return NextResponse.json({ settings, warehouses, listError });
}

/** Saves the selected NimbusPost warehouse_id used for all ops bookings. */
export async function PUT(req: NextRequest) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const warehouseId = typeof body.warehouseId === 'string' ? body.warehouseId.trim() : '';
    const warehouseName = typeof body.warehouseName === 'string' ? body.warehouseName.trim() : null;

    if (!warehouseId) {
        return NextResponse.json({ error: 'warehouseId is required.' }, { status: 400 });
    }

    const settings = await prisma.nimbusPostWarehouseSettings.upsert({
        where: { id: 'singleton' },
        create: {
            id: 'singleton',
            warehouseId,
            warehouseName: warehouseName || warehouseId,
            selectedAt: new Date(),
            lastError: null,
        },
        update: {
            warehouseId,
            warehouseName: warehouseName || warehouseId,
            selectedAt: new Date(),
            lastError: null,
        },
    });

    return NextResponse.json({ success: true, settings });
}

import { NextRequest, NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { parsePaidStackSnapshot } from '@/lib/ops/paidStackSnapshot';
import { parseOrderStickerAssets } from '@/lib/ops/stickerAssets';
import { getLatestThyrocareAddresses } from '@/lib/ops/thyrocareAddress';

export async function GET(req: NextRequest) {
    const admin = await getAdminSession();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const skuMaster = await ensureSkuMasterLoaded();

    const { searchParams } = new URL(req.url);
    const statusFilter = searchParams.get('status'); // comma-separated or single
    const search = searchParams.get('q')?.trim().toLowerCase() ?? '';
    const page = Math.max(1, Number(searchParams.get('page') ?? '1'));
    const pageSize = 50;

    const statusList = statusFilter
        ? statusFilter.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;

    // Only paid orders that have been assigned a UV order ID belong in ops.
    const paidFilter: Prisma.OrderWhereInput = {
        status: { notIn: ['pending', 'failed'] },
        uvOrderId: { not: null },
    };

    const orders = await prisma.order.findMany({
        where: {
            ...paidFilter,
            ...(statusList ? { status: { in: statusList } } : {}),
            ...(search
                ? {
                      OR: [
                          { uvOrderId: { contains: search, mode: 'insensitive' } },
                          { user: { name: { contains: search, mode: 'insensitive' } } },
                          { user: { phoneNumber: { contains: search } } },
                      ],
                  }
                : {}),
        },
        include: {
            user: { select: { id: true, name: true, phoneNumber: true, uvPatientId: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
    });

    // Batch-load approved IPDs for all users in this page
    const userIds = [...new Set(orders.map((o) => o.userId))];

    // City captured during onboarding/questionnaire — the closest thing we have to an address.
    const questionnaireResponses = await prisma.questionnaireResponse.findMany({
        where: { userId: { in: userIds } },
        select: { userId: true, responses: true },
    });
    const cityMap = new Map<string, string | null>();
    for (const qr of questionnaireResponses) {
        const responses = (qr.responses ?? {}) as Record<string, unknown>;
        const city = typeof responses.city === 'string' ? responses.city.trim() : '';
        cityMap.set(qr.userId, city || null);
    }

    // Fuller structured address from a Thyrocare home-collection booking, if the user made one.
    const thyrocareAddressMap = await getLatestThyrocareAddresses(userIds);

    const ipds = await prisma.iPD.findMany({
        where: { userId: { in: userIds }, state: { in: ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW'] } },
        orderBy: { version: 'desc' },
        select: { userId: true, clinicalEvaluation: true },
    });

    // userId → first (latest version) IPD stack
    const ipdMap = new Map<
        string,
        { mandatory: any[]; optional: any[]; fromPaidSnapshot: boolean; optionalUnconfirmed: boolean }
    >();
    for (const ipd of ipds) {
        if (ipdMap.has(ipd.userId)) continue; // already have latest
        const ce = (ipd.clinicalEvaluation ?? {}) as Record<string, any>;
        const stack = ce.stack;
        if (stack && Array.isArray(stack.mandatory)) {
            const enrich = (item: any) => {
                const sku = skuMaster[item.skuCode as string];
                return { ...item, subText: sku?.subText ?? null };
            };
            const optional = Array.isArray(stack.optional) ? (stack.optional as any[]) : [];
            ipdMap.set(ipd.userId, {
                mandatory: (stack.mandatory as any[]).map(enrich),
                // No paid checkout snapshot, so we can't tell which add-ons the user actually
                // paid for — show the IPD's optional list flagged as unconfirmed rather than
                // hiding it, so ops can see the full recommendation and verify before packing.
                optional: optional.map(enrich),
                fromPaidSnapshot: false,
                optionalUnconfirmed: optional.length > 0,
            });
        }
    }

    const totalCount = await prisma.order.count({
        where: {
            ...paidFilter,
            ...(statusList ? { status: { in: statusList } } : {}),
            ...(search
                ? {
                      OR: [
                          { uvOrderId: { contains: search, mode: 'insensitive' } },
                          { user: { name: { contains: search, mode: 'insensitive' } } },
                          { user: { phoneNumber: { contains: search } } },
                      ],
                  }
                : {}),
        },
    });

    const enrichStackFromSnapshot = (order: (typeof orders)[0]) => {
        const paid = parsePaidStackSnapshot(order.paidStackSnapshot);
        if (!paid) return ipdMap.get(order.userId) ?? null;
        const enrich = (item: Record<string, unknown>) => {
            const sku = skuMaster[String(item.skuCode ?? '')];
            return { ...item, subText: sku?.subText ?? null };
        };
        return {
            mandatory: paid.mandatory.map((i) => enrich(i as Record<string, unknown>)),
            optional: paid.optional.map((i) => enrich(i as Record<string, unknown>)),
            kitDays: paid.kitDays,
            fromPaidSnapshot: true,
            optionalUnconfirmed: false,
        };
    };

    return NextResponse.json({
        orders: orders.map((o) => ({
            id: o.id,
            uvOrderId: o.uvOrderId,
            orderId: o.orderId,
            status: o.status,
            amount: o.amount,
            currency: o.currency,
            trackingNumber: o.trackingNumber,
            labelPrinted: o.labelPrinted,
            labelPrintedAt: o.labelPrintedAt,
            dispatchedAt: o.dispatchedAt,
            deliveryDate: o.deliveryDate,
            opsNotes: o.opsNotes,
            qcChecks: o.qcChecks,
            day1ConfirmedAt: o.day1ConfirmedAt,
            day1ConfirmedBy: o.day1ConfirmedBy,
            isOpened: o.isOpened,
            createdAt: o.createdAt,
            updatedAt: o.updatedAt,
            user: o.user,
            uvPatientId: o.user.uvPatientId,
            shippingName: o.shippingName,
            shippingPhone: o.shippingPhone,
            shippingAddress: o.shippingAddress,
            shippingCity: o.shippingCity,
            shippingState: o.shippingState,
            shippingPincode: o.shippingPincode,
            rapidshypShipment: o.rapidshypShipment,
            rapidshypBookingError: o.rapidshypBookingError,
            nimbuspostShipment: o.nimbuspostShipment,
            nimbuspostBookingError: o.nimbuspostBookingError,
            shiprocketShipment: o.shiprocketShipment,
            shiprocketBookingError: o.shiprocketBookingError,
            city: cityMap.get(o.userId) ?? null,
            thyrocareAddress: thyrocareAddressMap.get(o.userId) ?? null,
            hasPaidStack: Boolean(parsePaidStackSnapshot(o.paidStackSnapshot)),
            stickerAssets: parseOrderStickerAssets(o.stickerAssets),
            ipdStack: enrichStackFromSnapshot(o),
        })),
        pagination: { page, pageSize, total: totalCount },
    });
}

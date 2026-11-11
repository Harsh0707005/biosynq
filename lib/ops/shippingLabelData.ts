/**
 * Assembles a shipping label for an order whose courier gives us no label of its own.
 *
 * NimbusPost books the shipment and answers `label_url: ""` every time; nothing arrives later
 * either, so their label only exists in their dashboard. This rebuilds the same label from the
 * data the booking was made with, so ops can print it from the panel.
 *
 * The item lines, weight and box come from the request body we stored when the shipment was
 * booked, not from the order as it stands today. That matters: a label has to describe the
 * parcel that was actually booked, and an edited stack would otherwise produce a label that
 * disagrees with the courier's own manifest.
 */

import { prisma } from '@/lib/prisma/db';
import { listNimbusPostWarehouses } from '@/lib/shipping/nimbuspost';

/** On the NimbusPost account, and printed on their label. Overridable without a deploy. */
const LEGAL_ENTITY = process.env.SHIPPING_LABEL_ENTITY?.trim() || 'Virtu AI Ventures Private Limited';
const SELLER_GSTIN = process.env.SHIPPING_LABEL_GSTIN?.trim() || '23AAJCV8487G1ZT';
const SUPPORT_EMAIL = process.env.SHIPPING_LABEL_EMAIL?.trim() || 'admin@uveraa.com';

/** Their label prints five item rows and collapses the rest into "+ N more items". */
export const LABEL_ITEM_ROWS = 5;

export interface LabelItem {
    sku: string;
    name: string;
    qty: number;
    unitPrice: number;
}

export interface LabelParty {
    /** "Uveraa warehouse" — the warehouse label, not the contact. */
    warehouseName: string;
    contactName: string | null;
    addressLine: string;
    city: string | null;
    state: string | null;
    pincode: string | null;
    phone: string | null;
    /** Printed on the pickup block only, as on theirs. */
    gstin?: string | null;
}

export interface ShippingLabelData {
    entityName: string;
    supportEmail: string;

    consigneeName: string;
    consigneeLines: string[];

    orderRef: string;
    orderDate: Date;
    orderTotal: number;

    paymentMode: string;
    weightKg: number | null;
    dimensionsCm: string | null;

    courierName: string;
    awb: string;

    items: LabelItem[];
    /** Items beyond the five that fit, shown as "+ N more items". */
    hiddenItemCount: number;

    pickup: LabelParty | null;
    returnTo: LabelParty | null;
}

const str = (v: unknown): string | null => {
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
    return null;
};
const num = (v: unknown): number | null => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v);
    return null;
};
const rec = (v: unknown): Record<string, unknown> | null =>
    v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/**
 * The warehouse the shipment was booked against, read live from NimbusPost.
 *
 * Only the id is stored on our side, and a label carrying a stale return address sends failed
 * deliveries to the wrong place — so this is fetched rather than cached.
 */
async function resolveWarehouse(): Promise<LabelParty | null> {
    const settings = await prisma.nimbusPostWarehouseSettings.findUnique({
        where: { id: 'singleton' },
    });
    if (!settings?.warehouseId) return null;

    let warehouses: Awaited<ReturnType<typeof listNimbusPostWarehouses>>;
    try {
        warehouses = await listNimbusPostWarehouses();
    } catch {
        return null;
    }
    const match = warehouses.find((w) => w.warehouseId === settings.warehouseId) ?? warehouses[0];
    if (!match) return null;

    const addr = rec(match.address) ?? {};
    const contact = rec(match.contactPerson) ?? {};
    const line = str(addr.address);
    if (!line) return null;

    return {
        warehouseName: match.name,
        contactName: str(contact.name),
        addressLine: [line, str(addr.address_opt)].filter(Boolean).join(', '),
        city: str(addr.city),
        state: str(addr.state),
        pincode: str(addr.pincode),
        phone: str(contact.phone),
    };
}

export type LabelResult =
    | { ok: true; data: ShippingLabelData }
    | { ok: false; status: number; error: string };

export async function buildShippingLabelData(orderId: string): Promise<LabelResult> {
    const order = await prisma.order.findUnique({
        where: { id: orderId },
        select: {
            id: true,
            uvOrderId: true,
            amount: true,
            createdAt: true,
            shippingName: true,
            shippingPhone: true,
            shippingAddress: true,
            shippingCity: true,
            shippingState: true,
            shippingPincode: true,
            nimbuspostShipment: true,
            user: { select: { name: true, phoneNumber: true } },
        },
    });
    if (!order) return { ok: false, status: 404, error: 'Order not found' };

    const shipment = rec(order.nimbuspostShipment);
    const awb = str(shipment?.awb);
    if (!awb) {
        return {
            ok: false,
            status: 409,
            error: 'This order has no NimbusPost AWB yet — book the courier first.',
        };
    }

    // The booking as it was sent. Nothing here is recomputed from the order, so the label
    // always describes the parcel the courier was told about.
    const log = await prisma.nimbusPostBookingLog.findFirst({
        where: { orderId: order.id, success: true },
        orderBy: { createdAt: 'desc' },
        select: { requestBody: true },
    });
    const req = rec(log?.requestBody);
    const pkg = rec(req?.package);
    const rawItems = Array.isArray(req?.items) ? (req!.items as unknown[]) : [];

    const items: LabelItem[] = rawItems
        .map((raw) => {
            const r = rec(raw);
            if (!r) return null;
            return {
                sku: str(r.sku) ?? '',
                name: str(r.name) ?? '',
                qty: num(r.qty) ?? 1,
                unitPrice: num(r.price) ?? 0,
            };
        })
        .filter((i): i is LabelItem => Boolean(i));

    const warehouse = await resolveWarehouse();

    const consigneeCityState = [order.shippingCity, order.shippingState].filter(Boolean).join(', ');
    const consigneeTail = [consigneeCityState, order.shippingPincode].filter(Boolean).join(' - ');

    return {
        ok: true,
        data: {
            entityName: LEGAL_ENTITY,
            supportEmail: SUPPORT_EMAIL,

            consigneeName: (order.shippingName || order.user.name || 'Customer').toUpperCase(),
            consigneeLines: [order.shippingAddress, consigneeTail].filter(
                (l): l is string => Boolean(l && l.trim()),
            ),

            orderRef: order.uvOrderId ?? order.id,
            orderDate: order.createdAt,
            orderTotal: order.amount,

            // We take payment at checkout, so a parcel of ours is never cash on delivery.
            paymentMode: str(req?.payment_mode)?.toLowerCase() === 'cod' ? 'COD' : 'Prepaid',
            weightKg: num(pkg?.weight),
            dimensionsCm:
                pkg && num(pkg.length) && num(pkg.width) && num(pkg.height)
                    ? `${num(pkg.length)} X ${num(pkg.width)} X ${num(pkg.height)}`
                    : null,

            courierName: (str(shipment?.courierName) ?? 'Courier').toUpperCase(),
            awb,

            items: items.slice(0, LABEL_ITEM_ROWS),
            hiddenItemCount: Math.max(0, items.length - LABEL_ITEM_ROWS),

            pickup: warehouse ? { ...warehouse, gstin: SELLER_GSTIN } : null,
            returnTo: warehouse,
        },
    };
}

/** "Uveraa warehouse, Himanshu Satoiya, <address> <CITY>, <STATE> - <pin> , Mobile No.: <phone>" */
export function partyBlock(p: LabelParty, includeGstin: boolean): string {
    const place = [p.city, p.state].filter(Boolean).join(', ');
    const parts = [
        `${p.warehouseName},`,
        p.contactName ? `${p.contactName},` : null,
        p.addressLine,
        place ? `${place}${p.pincode ? ` - ${p.pincode}` : ''}` : p.pincode,
        p.phone ? `, Mobile No.: ${p.phone}` : null,
        includeGstin && p.gstin ? `, GST No: ${p.gstin}` : null,
    ].filter(Boolean);
    return parts.join(' ').replace(/\s+,/g, ',').replace(/\s{2,}/g, ' ').trim();
}

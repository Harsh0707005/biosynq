/**
 * Server-side Meta Conversions API: the source of truth for Purchase.
 *
 * A Purchase is reported once per paid order, from the server, when the payment is confirmed. The
 * `event_id` is the order's id and the browser's Purchase (on the one-time success page) uses the same
 * `eventID`, so Meta keeps one sale however many copies reach it. Nothing here runs for a URL visit.
 */
import { createHash } from 'crypto';
import { prisma } from '@/lib/prisma/db';
import { shouldReportOrder } from '@/lib/analytics/adAttribution';
import { isDevSafeMode, logDevSafeModeBlock } from '@/lib/env/devSafeMode';
import { logAppError } from '@/lib/logging/appErrorLog';

export const META_PIXEL_ID = '936431505844161';
/** Graph API versions expire two years after release; override with META_GRAPH_VERSION when Meta retires this one. */
export const META_GRAPH_VERSION = process.env.META_GRAPH_VERSION?.trim() || 'v24.0';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Meta's normalisation rules: lower-case, and for names, cities and states only letters a–z (no spaces). */
const lettersOnly = (v: string) => v.trim().toLowerCase().replace(/[^a-z]/g, '');

function hashed(value: string | null | undefined, normalise: (v: string) => string): string[] | undefined {
    if (!value) return undefined;
    const n = normalise(value);
    return n ? [sha256(n)] : undefined;
}

/** An Indian mobile in Meta's form: country code plus ten digits, digits only. */
const indiaPhone = (v: string) => {
    const digits = v.replace(/\D/g, '');
    return digits.length >= 10 ? `91${digits.slice(-10)}` : '';
};

export type PurchaseOrder = {
    id: string;
    amount: number;
    currency: string;
    uvOrderId: string | null;
    fbp: string | null;
    fbc: string | null;
    shippingCity: string | null;
    shippingState: string | null;
    shippingPincode: string | null;
    user: {
        name: string | null;
        email: string | null;
        phoneNumber: string | null;
        whatsappNumber: string | null;
        addressCity: string | null;
        addressState: string | null;
        addressPincode: string | null;
    };
};

export function buildUserData(order: PurchaseOrder, client?: { ip?: string | null; userAgent?: string | null }) {
    const parts = (order.user.name ?? '').trim().split(/\s+/).filter(Boolean);
    const ud: Record<string, unknown> = {
        em: hashed(order.user.email, (v) => v.trim().toLowerCase()),
        ph: hashed(order.user.phoneNumber || order.user.whatsappNumber, indiaPhone),
        fn: hashed(parts[0], lettersOnly),
        ln: hashed(parts.length > 1 ? parts[parts.length - 1] : null, lettersOnly),
        ct: hashed(order.shippingCity ?? order.user.addressCity, lettersOnly),
        st: hashed(order.shippingState ?? order.user.addressState, lettersOnly),
        zp: hashed(order.shippingPincode ?? order.user.addressPincode, (v) => v.trim().toLowerCase().replace(/[^a-z0-9]/g, '')),
        country: [sha256('in')],
        // Raw, never hashed.
        fbp: order.fbp || undefined,
        fbc: order.fbc || undefined,
        client_ip_address: client?.ip || undefined,
        client_user_agent: client?.userAgent || undefined,
    };
    for (const k of Object.keys(ud)) if (ud[k] === undefined) delete ud[k];
    return ud;
}

export type PurchaseResult = 'sent' | 'already_sent' | 'skipped' | 'failed';

/**
 * Reports a paid order to Meta exactly once. The order is claimed (metaPurchaseSentAt set) before
 * the call, so two simultaneous confirmations cannot both send; if Meta rejects it the claim is
 * released so a retry can try again.
 */
export async function reportPurchaseToMeta(
    orderId: string,
    options: { client?: { ip?: string | null; userAgent?: string | null }; eventTime?: number } = {},
): Promise<PurchaseResult> {
    if (isDevSafeMode()) {
        logDevSafeModeBlock('meta_capi_purchase');
        return 'skipped';
    }
    const token = process.env.META_CAPI_ACCESS_TOKEN?.trim();
    if (!token) return 'skipped';

    // Only orders that carry a Meta click id are reported. Checked before the order is claimed,
    // so `metaPurchaseSentAt` stays null and the sale can still be reported later if the gate
    // is switched off.
    const gate = await prisma.order.findUnique({ where: { id: orderId }, select: { fbc: true } });
    if (!gate) return 'skipped';
    if (!shouldReportOrder(gate)) return 'skipped';

    const claimed = await prisma.order.updateMany({
        where: { id: orderId, metaPurchaseSentAt: null },
        data: { metaPurchaseSentAt: new Date() },
    });
    if (claimed.count === 0) return 'already_sent';

    try {
        const order = await prisma.order.findUnique({
            where: { id: orderId },
            select: {
                id: true,
                amount: true,
                currency: true,
                uvOrderId: true,
                fbp: true,
                fbc: true,
                shippingCity: true,
                shippingState: true,
                shippingPincode: true,
                user: {
                    select: {
                        name: true,
                        email: true,
                        phoneNumber: true,
                        whatsappNumber: true,
                        addressCity: true,
                        addressState: true,
                        addressPincode: true,
                    },
                },
            },
        });
        if (!order) throw new Error('order missing');

        const value = Math.round(order.amount * 100) / 100;
        const payload: Record<string, unknown> = {
            data: [
                {
                    event_name: 'Purchase',
                    event_time: options.eventTime ?? Math.floor(Date.now() / 1000),
                    // The deduplication key: the browser's Purchase carries this same value as eventID.
                    event_id: order.id,
                    action_source: 'website',
                    event_source_url: 'https://uveraa.com/plan/thank-you-spb',
                    user_data: buildUserData(order, options.client),
                    custom_data: {
                        currency: order.currency || 'INR',
                        value,
                        // Identical to the browser's order_id and to event_id, so the three can never disagree.
                        order_id: order.id,
                        content_type: 'product',
                        contents: [{ id: 'uveraa-kit', quantity: 1, item_price: value }],
                    },
                },
            ],
        };
        if (process.env.META_TEST_EVENT_CODE?.trim()) payload.test_event_code = process.env.META_TEST_EVENT_CODE.trim();

        const res = await fetch(
            `https://graph.facebook.com/${META_GRAPH_VERSION}/${META_PIXEL_ID}/events?access_token=${encodeURIComponent(token)}`,
            { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
        );
        const body = await res.json().catch(() => ({}));
        if (!res.ok || body?.error) throw new Error(`Meta CAPI ${res.status}: ${JSON.stringify(body).slice(0, 500)}`);
        return 'sent';
    } catch (err) {
        await prisma.order
            .updateMany({ where: { id: orderId }, data: { metaPurchaseSentAt: null } })
            .catch(() => undefined);
        logAppError('meta.capi.purchase', err, { orderId });
        return 'failed';
    }
}

/**
 * NimbusPost Partner API v2 outbound webhook handling.
 *
 * Docs: https://api-v2.nimbuspost.com/docs/reference/webhooks
 *
 * - Events: order.created | order.updated | tracking.updated
 * - Body: flat 23-key WebhookEventPayload (unused keys are "")
 * - Auth: x-nimbus-signature = sha256=<HMAC-SHA256(rawBody, secret)>
 * - Idempotency: dedupe on x-nimbus-delivery (at-least-once delivery)
 */

import { createHmac, timingSafeEqual } from 'crypto';
import { prisma } from '@/lib/prisma/db';
import { isForwardOrderTransition, notifyUserOrderStatusEmail } from '@/lib/email/orderLifecycleEmails';
import { sendUserOrderShipped, sendUserOrderDelivered } from '@/lib/whatsapp/journey/phase3Messages';

export const NIMBUSPOST_WEBHOOK_EVENTS = [
  'order.created',
  'order.updated',
  'tracking.updated',
] as const;

export type NimbusPostWebhookEventType = (typeof NIMBUSPOST_WEBHOOK_EVENTS)[number];

/** Ops statuses we may apply from a NimbusPost scan / order update. */
export type BiosyncOpsStatusFromNimbus = 'SHIPPED' | 'DELIVERED';

/**
 * Flat payload NimbusPost POSTs to every subscription URL.
 * All 23 keys are always present; unused ones are "".
 */
export interface NimbusPostWebhookPayload {
  id: string;
  order_id: string;
  order_number: string;
  created: string;
  awb_number: string;
  status: string;
  event_time: string;
  location: string;
  message: string;
  rto_awb: string;
  edd: string;
  status_code: string;
  payment_type: string;
  courier_id: string;
  courier_name: string;
  pickup_date: string;
  rto_initiate_date: string;
  delivered_date: string;
  shipped_date: string;
  warehouse_id: string;
  rto_warehouse_id: string;
  rto_status: string;
  shipment_info: string;
}

export type WebhookProcessingResult =
  | 'processed'
  | 'ignored_unmapped'
  | 'ignored_no_forward'
  | 'ignored_no_order'
  | 'ignored_event'
  | 'duplicate'
  | 'error';

/**
 * Documented status examples from NimbusPost Webhooks API Reference
 * (`status` is space-separated lowercase, e.g. "in transit", "rto initiated").
 *
 * Mapped → Biosync ops status. Unmapped statuses are ignored (still audited).
 */
const STATUS_TO_OPS: Record<string, BiosyncOpsStatusFromNimbus> = {
  // order.updated / tracking.updated — package with courier
  shipped: 'SHIPPED',
  'in transit': 'SHIPPED',
  'out for delivery': 'SHIPPED',
  'picked up': 'SHIPPED',
  picked: 'SHIPPED',
  ofd: 'SHIPPED',

  // terminal success
  delivered: 'DELIVERED',
};

/** Statuses NimbusPost documents (or clearly imply) that have no Biosync ops state. */
export const NIMBUSPOST_IGNORED_STATUSES = [
  'created',
  'booked',
  'cancelled',
  'rto initiated',
  'rto in transit',
  'rto delivered',
  'pending pickup',
  'undelivered',
] as const;

export function normalizeNimbusStatus(raw: string | null | undefined): string {
  return (raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

/**
 * Maps a NimbusPost `status` string to Biosync ops status, or null if unmapped.
 * RTO / cancelled / created / booked never map — no sensible Biosync ops state.
 */
export function mapNimbusStatusToOps(rawStatus: string | null | undefined): BiosyncOpsStatusFromNimbus | null {
  const status = normalizeNimbusStatus(rawStatus);
  if (!status) return null;

  // Never treat RTO / return paths as forward DELIVERED / SHIPPED.
  if (status.includes('rto') || status.includes('return')) return null;
  if (status === 'cancelled' || status.includes('cancel')) return null;

  if (STATUS_TO_OPS[status]) return STATUS_TO_OPS[status];

  // Soft match for variants like "out for delivery - attempt 1"
  if (status.startsWith('out for delivery')) return 'SHIPPED';
  if (status.startsWith('in transit')) return 'SHIPPED';
  if (status === 'delivered' || status.startsWith('delivered ')) return 'DELIVERED';

  return null;
}

/** HMAC-SHA256 of raw body bytes; header form `sha256=<lowercase hex>`. */
export function verifyNimbusPostSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
): boolean {
  if (!signatureHeader?.startsWith('sha256=')) return false;
  const receivedHex = signatureHeader.slice('sha256='.length);
  const expectedHex = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  try {
    const a = Buffer.from(expectedHex, 'hex');
    const b = Buffer.from(receivedHex, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function parseNimbusPostWebhookPayload(raw: unknown): NimbusPostWebhookPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  // Require the documented identity fields; other keys may be "" per the flat schema.
  if (typeof o.order_id !== 'string' && typeof o.awb_number !== 'string' && typeof o.status !== 'string') {
    return null;
  }
  const str = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : '');
  return {
    id: str('id'),
    order_id: str('order_id'),
    order_number: str('order_number'),
    created: str('created'),
    awb_number: str('awb_number'),
    status: str('status'),
    event_time: str('event_time'),
    location: str('location'),
    message: str('message'),
    rto_awb: str('rto_awb'),
    edd: str('edd'),
    status_code: str('status_code'),
    payment_type: str('payment_type'),
    courier_id: str('courier_id'),
    courier_name: str('courier_name'),
    pickup_date: str('pickup_date'),
    rto_initiate_date: str('rto_initiate_date'),
    delivered_date: str('delivered_date'),
    shipped_date: str('shipped_date'),
    warehouse_id: str('warehouse_id'),
    rto_warehouse_id: str('rto_warehouse_id'),
    rto_status: str('rto_status'),
    shipment_info: str('shipment_info'),
  };
}

function stripRebookSuffix(orderNumber: string): string {
  return orderNumber.replace(/-R\d+$/i, '');
}

/**
 * Resolve Biosync Order from webhook identifiers.
 * Lookup order: AWB → nimbuspostOrderId → order_number (uvOrderId / rebook suffix).
 */
export async function findOrderForNimbusWebhook(payload: NimbusPostWebhookPayload) {
  const awb = payload.awb_number.trim();
  const nimbusOrderId = payload.order_id.trim();
  const orderNumber = payload.order_number.trim();
  const baseOrderNumber = orderNumber ? stripRebookSuffix(orderNumber) : '';

  if (awb) {
    const byTracking = await prisma.order.findFirst({
      where: { trackingNumber: awb },
    });
    if (byTracking) return byTracking;

    // JSON path on nimbuspostShipment.awb (Postgres jsonb)
    const byShipmentAwb = await prisma.order.findFirst({
      where: { nimbuspostShipment: { path: ['awb'], equals: awb } },
    });
    if (byShipmentAwb) return byShipmentAwb;
  }

  if (nimbusOrderId) {
    const byNimbusId = await prisma.order.findFirst({
      where: { nimbuspostOrderId: nimbusOrderId },
    });
    if (byNimbusId) return byNimbusId;
  }

  if (orderNumber) {
    const byUv = await prisma.order.findFirst({
      where: {
        OR: [
          { uvOrderId: orderNumber },
          ...(baseOrderNumber && baseOrderNumber !== orderNumber
            ? [{ uvOrderId: baseOrderNumber }]
            : []),
          { id: orderNumber },
          ...(baseOrderNumber && baseOrderNumber !== orderNumber ? [{ id: baseOrderNumber }] : []),
        ],
      },
    });
    if (byUv) return byUv;
  }

  return null;
}

function fireStatusNotifications(params: {
  userId: string;
  orderId: string;
  uvOrderId: string | null;
  status: string;
  amount: number;
  currency: string;
  trackingNumber: string | null;
  shippingAddress: string | null;
  fromStatus: string;
}): void {
  const { status, fromStatus } = params;
  if (!isForwardOrderTransition(fromStatus, status)) return;

  setImmediate(() => {
    notifyUserOrderStatusEmail({
      userId: params.userId,
      status: params.status,
      orderId: params.orderId,
      uvOrderId: params.uvOrderId,
      amount: params.amount,
      currency: params.currency,
      trackingNumber: params.trackingNumber,
      shippingAddress: params.shippingAddress,
    }).catch((err) =>
      console.error('[nimbuspost-webhook] order lifecycle email error:', err),
    );

    if (status === 'SHIPPED') {
      sendUserOrderShipped(params.userId, params.orderId).catch((err) =>
        console.error('[nimbuspost-webhook] order shipped WhatsApp error:', err),
      );
    }

    if (status === 'DELIVERED') {
      sendUserOrderDelivered(params.userId, params.orderId).catch((err) =>
        console.error('[nimbuspost-webhook] order delivered WhatsApp error:', err),
      );
    }
  });
}

export interface ProcessWebhookOutcome {
  result: WebhookProcessingResult;
  orderId?: string;
  mappedStatus?: BiosyncOpsStatusFromNimbus | null;
  previousStatus?: string;
  message?: string;
}

/**
 * Apply a verified NimbusPost webhook: audit row, map status, update order + notify
 * when advancing forward (same notifications as manual admin ops PATCH).
 */
function isTerminalWebhookResult(result: string): boolean {
  return (
    result === 'processed' ||
    result === 'ignored_unmapped' ||
    result === 'ignored_no_forward' ||
    result === 'ignored_no_order' ||
    result === 'ignored_event' ||
    result === 'duplicate'
  );
}

export async function processNimbusPostWebhook(params: {
  deliveryId: string;
  eventType: string;
  payload: NimbusPostWebhookPayload;
  rawPayload: Record<string, unknown>;
}): Promise<ProcessWebhookOutcome> {
  const { deliveryId, eventType, payload, rawPayload } = params;

  const existing = await prisma.nimbusPostWebhookEvent.findUnique({
    where: { deliveryId },
  });
  // Terminal outcomes are idempotent; incomplete/error rows may be retried.
  if (existing && existing.processedAt && isTerminalWebhookResult(existing.processingResult)) {
    return {
      result: 'duplicate',
      orderId: existing.orderId ?? undefined,
      mappedStatus: existing.mappedStatus as BiosyncOpsStatusFromNimbus | null,
      message: 'Already processed',
    };
  }

  // Test deliveries use delivery id `test_<subscriptionId>` and may not match a real order.
  const isTestDelivery = deliveryId.startsWith('test_');

  const mappedStatus = mapNimbusStatusToOps(payload.status);

  // Claim the deliveryId up front (or reuse an incomplete row from a prior failed attempt).
  let eventRow = existing;
  if (!eventRow) {
    try {
      eventRow = await prisma.nimbusPostWebhookEvent.create({
        data: {
          deliveryId,
          eventType,
          nimbusStatus: payload.status || null,
          awbNumber: payload.awb_number || null,
          orderNumber: payload.order_number || null,
          nimbusOrderId: payload.order_id || null,
          rawPayload: rawPayload as object,
          mappedStatus,
          processingResult: 'error', // provisional until finish()
        },
      });
    } catch (err) {
      const code = err && typeof err === 'object' && 'code' in err ? (err as { code?: string }).code : undefined;
      if (code === 'P2002') {
        const raced = await prisma.nimbusPostWebhookEvent.findUnique({ where: { deliveryId } });
        if (raced && raced.processedAt && isTerminalWebhookResult(raced.processingResult)) {
          return {
            result: 'duplicate',
            orderId: raced.orderId ?? undefined,
            mappedStatus: raced.mappedStatus as BiosyncOpsStatusFromNimbus | null,
            message: 'Already processed (race)',
          };
        }
        // Concurrent in-flight claim — do not double-apply; first worker owns this delivery.
        return {
          result: 'duplicate',
          orderId: raced?.orderId ?? undefined,
          mappedStatus: (raced?.mappedStatus as BiosyncOpsStatusFromNimbus | null) ?? mappedStatus,
          message: 'Concurrent delivery in progress',
        };
      }
      throw err;
    }
  }

  if (!eventRow) {
    throw new Error(`Failed to claim webhook delivery ${deliveryId}`);
  }

  const finish = async (
    result: WebhookProcessingResult,
    extra: { orderId?: string | null; errorMessage?: string | null; mappedStatus?: string | null } = {},
  ): Promise<ProcessWebhookOutcome> => {
    await prisma.nimbusPostWebhookEvent.update({
      where: { id: eventRow!.id },
      data: {
        processingResult: result,
        orderId: extra.orderId ?? undefined,
        mappedStatus: extra.mappedStatus !== undefined ? extra.mappedStatus : mappedStatus,
        errorMessage: extra.errorMessage ?? null,
        processedAt: new Date(),
        nimbusStatus: payload.status || null,
        awbNumber: payload.awb_number || null,
        orderNumber: payload.order_number || null,
        nimbusOrderId: payload.order_id || null,
        rawPayload: rawPayload as object,
      },
    });
    return {
      result,
      orderId: extra.orderId ?? undefined,
      mappedStatus: (extra.mappedStatus !== undefined ? extra.mappedStatus : mappedStatus) as BiosyncOpsStatusFromNimbus | null,
      message: extra.errorMessage ?? undefined,
    };
  };

  try {
    // order.created never advances kit ops status for us.
    if (eventType === 'order.created') {
      return await finish('ignored_event', { errorMessage: 'order.created ignored (no ops status change)' });
    }

    if (!mappedStatus) {
      return await finish('ignored_unmapped', {
        errorMessage: `Unmapped NimbusPost status "${payload.status || '(empty)'}"`,
      });
    }

    if (isTestDelivery && (!payload.awb_number || payload.awb_number.startsWith('TEST'))) {
      return await finish('ignored_no_order', { errorMessage: 'Test delivery — no matching order expected' });
    }

    const order = await findOrderForNimbusWebhook(payload);
    if (!order) {
      return await finish('ignored_no_order', {
        errorMessage: `No order for awb=${payload.awb_number || '-'} order_id=${payload.order_id || '-'} order_number=${payload.order_number || '-'}`,
      });
    }

    if (!isForwardOrderTransition(order.status, mappedStatus)) {
      // Same or regressive status — idempotent no-op (no double notify).
      return await finish('ignored_no_forward', {
        orderId: order.id,
        errorMessage: `No forward transition ${order.status} → ${mappedStatus}`,
      });
    }

    const data: Record<string, unknown> = {
      status: mappedStatus,
      updatedAt: new Date(),
    };
    if (mappedStatus === 'SHIPPED' && !order.dispatchedAt) data.dispatchedAt = new Date();
    if (mappedStatus === 'DELIVERED' && !order.deliveryDate) data.deliveryDate = new Date();
    if (payload.awb_number && !order.trackingNumber) data.trackingNumber = payload.awb_number;

    const previousStatus = order.status;
    const updated = await prisma.order.update({ where: { id: order.id }, data });

    fireStatusNotifications({
      userId: updated.userId,
      orderId: updated.id,
      uvOrderId: updated.uvOrderId,
      status: updated.status,
      amount: updated.amount,
      currency: updated.currency,
      trackingNumber: updated.trackingNumber,
      shippingAddress: updated.shippingAddress,
      fromStatus: previousStatus,
    });

    await prisma.nimbusPostWebhookEvent.update({
      where: { id: eventRow.id },
      data: {
        processingResult: 'processed',
        orderId: updated.id,
        mappedStatus,
        processedAt: new Date(),
        errorMessage: null,
      },
    });

    return {
      result: 'processed',
      orderId: updated.id,
      mappedStatus,
      previousStatus,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown webhook processing error';
    await prisma.nimbusPostWebhookEvent.update({
      where: { id: eventRow.id },
      data: {
        processingResult: 'error',
        errorMessage: message,
        // Leave processedAt null so a retry can resume.
      },
    });
    throw err;
  }
}

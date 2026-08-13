/**
 * NimbusPost Partner API v2 outbound webhook receiver.
 *
 * Register (dashboard Settings → Webhooks, or POST /v2/webhooks) with:
 *   URL:    https://<your-host>/api/webhooks/nimbuspost
 *   Events: tracking.updated (and optionally order.updated)
 *   Secret: same value as env NIMBUSPOST_WEBHOOK_SECRET
 *
 * Docs: https://api-v2.nimbuspost.com/docs/reference/webhooks
 */

import { NextRequest, NextResponse } from 'next/server';
import { logAppError } from '@/lib/logging/appErrorLog';
import {
  verifyNimbusPostSignature,
  parseNimbusPostWebhookPayload,
  processNimbusPostWebhook,
  NIMBUSPOST_WEBHOOK_EVENTS,
  type NimbusPostWebhookEventType,
} from '@/lib/shipping/nimbuspostWebhook';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LOG_PREFIX = '[nimbuspost-webhook]';

function ok(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status });
}

export async function POST(request: NextRequest) {
  const secret = process.env.NIMBUSPOST_WEBHOOK_SECRET?.trim();
  if (!secret) {
    console.error(`${LOG_PREFIX} NIMBUSPOST_WEBHOOK_SECRET is not set`);
    return ok({ error: 'Webhook not configured' }, 503);
  }

  const rawBody = await request.text();
  const signature = request.headers.get('x-nimbus-signature');
  if (!verifyNimbusPostSignature(rawBody, signature, secret)) {
    return ok({ error: 'Invalid signature' }, 401);
  }

  const deliveryId = request.headers.get('x-nimbus-delivery')?.trim();
  const eventType = request.headers.get('x-nimbus-event')?.trim() ?? '';

  if (!deliveryId) {
    return ok({ error: 'Missing x-nimbus-delivery header' }, 400);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch (e) {
    logAppError('nimbuspost.webhook.json_parse', e, { deliveryId });
    return ok({ error: 'Invalid JSON body' }, 400);
  }

  const payload = parseNimbusPostWebhookPayload(parsedJson);
  if (!payload) {
    return ok({ error: 'Unrecognized payload shape' }, 400);
  }

  if (!NIMBUSPOST_WEBHOOK_EVENTS.includes(eventType as NimbusPostWebhookEventType)) {
    // Acknowledge unknown event types so NimbusPost does not auto-pause us.
    console.warn(`${LOG_PREFIX} ignoring unknown event type`, { deliveryId, eventType });
    return ok({ ok: true, ignored: true, reason: 'unknown_event', eventType });
  }

  try {
    const outcome = await processNimbusPostWebhook({
      deliveryId,
      eventType,
      payload,
      rawPayload: parsedJson as Record<string, unknown>,
    });

    // Always 2xx after signature verification so retries / auto-pause stay healthy.
    // Duplicate deliveries and unmapped statuses are intentional no-ops.
    return ok({
      ok: true,
      result: outcome.result,
      orderId: outcome.orderId ?? null,
      mappedStatus: outcome.mappedStatus ?? null,
      previousStatus: outcome.previousStatus ?? null,
      message: outcome.message ?? null,
    });
  } catch (err) {
    logAppError('nimbuspost.webhook.process', err, { deliveryId, eventType });
    console.error(`${LOG_PREFIX} process failed`, err);
    // 5xx so NimbusPost retries; deliveryId unique insert may already have landed —
    // on retry we return duplicate after the first successful persist.
    return ok({ error: 'Processing failed' }, 500);
  }
}

/** Health / misconfiguration check — NimbusPost only POSTs. */
export async function GET() {
  const configured = Boolean(process.env.NIMBUSPOST_WEBHOOK_SECRET?.trim());
  return ok({
    ok: true,
    service: 'nimbuspost-webhook',
    configured,
    events: [...NIMBUSPOST_WEBHOOK_EVENTS],
  });
}

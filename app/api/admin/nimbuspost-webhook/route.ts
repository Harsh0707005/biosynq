import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import {
  ensureNimbusPostWebhookSubscription,
  listNimbusPostWebhooks,
  resolveNimbusPostWebhookEndpointUrl,
  sendNimbusPostWebhookTest,
  NimbusPostConfigError,
  NimbusPostBookingError,
} from '@/lib/shipping/nimbuspost';

export async function GET() {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const settings = await prisma.nimbusPostWebhookSettings.findUnique({ where: { id: 'singleton' } });
  const endpointUrl = resolveNimbusPostWebhookEndpointUrl();
  const secretConfigured = Boolean(process.env.NIMBUSPOST_WEBHOOK_SECRET?.trim());

  let subscriptions: Awaited<ReturnType<typeof listNimbusPostWebhooks>> = [];
  let listError: string | null = null;
  try {
    subscriptions = await listNimbusPostWebhooks();
  } catch (err) {
    listError =
      err instanceof NimbusPostConfigError || err instanceof NimbusPostBookingError || err instanceof Error
        ? err.message
        : 'Could not list NimbusPost webhooks';
  }

  return NextResponse.json({
    settings,
    endpointUrl,
    secretConfigured,
    subscriptions,
    listError,
  });
}

/**
 * POST body:
 *   { action: 'register' } — create-or-reuse subscription for our public webhook URL
 *   { action: 'test' } — fire a signed tracking.updated sample at our endpoint
 */
export async function POST(req: NextRequest) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const action = typeof body.action === 'string' ? body.action : 'register';

  try {
    if (action === 'test') {
      const settings = await prisma.nimbusPostWebhookSettings.findUnique({ where: { id: 'singleton' } });
      const subscriptionId =
        (typeof body.subscriptionId === 'string' && body.subscriptionId.trim()) ||
        settings?.subscriptionId;
      if (!subscriptionId) {
        return NextResponse.json(
          { error: 'No webhook subscription registered yet. Register first.' },
          { status: 400 },
        );
      }
      const result = await sendNimbusPostWebhookTest(subscriptionId);
      return NextResponse.json({ success: true, result });
    }

    const ensured = await ensureNimbusPostWebhookSubscription();
    const settings = await prisma.nimbusPostWebhookSettings.upsert({
      where: { id: 'singleton' },
      create: {
        id: 'singleton',
        subscriptionId: ensured.subscription.id,
        name: ensured.subscription.name,
        url: ensured.subscription.url,
        events: ensured.subscription.events,
        status: ensured.subscription.status,
        registeredAt: new Date(),
        lastError: null,
      },
      update: {
        subscriptionId: ensured.subscription.id,
        name: ensured.subscription.name,
        url: ensured.subscription.url,
        events: ensured.subscription.events,
        status: ensured.subscription.status,
        registeredAt: new Date(),
        lastError: null,
      },
    });

    return NextResponse.json({
      success: true,
      created: ensured.created,
      settings,
      subscription: ensured.subscription,
    });
  } catch (err) {
    const message =
      err instanceof NimbusPostConfigError || err instanceof NimbusPostBookingError || err instanceof Error
        ? err.message
        : 'NimbusPost webhook action failed';

    await prisma.nimbusPostWebhookSettings.upsert({
      where: { id: 'singleton' },
      create: { id: 'singleton', lastError: message },
      update: { lastError: message },
    });

    const status = err instanceof NimbusPostConfigError ? 503 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { appBaseUrl } from '@/lib/email/brandedLayout';
import { resolveOrderTrackingUrl } from '@/lib/shipping/trackingUrl';

/**
 * Public redirect used by the WhatsApp `user_order_shipped` dynamic Track button.
 * Meta URL buttons require a fixed domain + dynamic suffix — we resolve the suffix
 * (order id or AWB) to the RapidShyp / NimbusPost tracking page.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code: raw } = await params;
  const code = decodeURIComponent(raw || '').trim();
  const dashboard = `${appBaseUrl()}/dashboard`;

  if (!code) {
    return NextResponse.redirect(dashboard, 302);
  }

  const select = {
    id: true,
    trackingNumber: true,
    rapidshypShipment: true,
    nimbuspostShipment: true,
    shiprocketShipment: true,
  } as const;

  let order = await prisma.order.findUnique({ where: { id: code }, select });
  if (!order) {
    order = await prisma.order.findFirst({
      where: { trackingNumber: code },
      orderBy: { updatedAt: 'desc' },
      select,
    });
  }

  if (!order) {
    // Unknown code — still try public RapidShyp / NimbusPost patterns by AWB shape.
    const trackingUrl = resolveOrderTrackingUrl({ trackingNumber: code });
    if (trackingUrl) return NextResponse.redirect(trackingUrl, 302);
    return NextResponse.redirect(dashboard, 302);
  }

  const trackingUrl = resolveOrderTrackingUrl(order);
  if (trackingUrl) return NextResponse.redirect(trackingUrl, 302);
  return NextResponse.redirect(dashboard, 302);
}

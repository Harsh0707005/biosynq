/**
 * Transactional emails for kit order lifecycle — payment + ops stages.
 * Signed as Team Uveraa; skips quietly when the user has no email on file.
 */

import { sendEmail } from '@/lib/email/resend';
import {
  EMAIL_BRAND,
  appBaseUrl,
  escapeHtml,
  plainTextSignOff,
  renderBrandedEmail,
} from '@/lib/email/brandedLayout';

const FROM = 'Team Uveraa <info@uveraa.com>';

/** Ops / payment statuses that trigger a customer email. */
export const ORDER_EMAIL_STATUSES = [
  'NEW',
  'IN_PROCESSING',
  'PRINTED',
  'PACKING',
  'QC_PASSED',
  'INVOICED',
  'READY_FOR_PICKUP',
  'SHIPPED',
  'DELIVERED',
  'ACTIVE',
] as const;

export type OrderEmailStatus = (typeof ORDER_EMAIL_STATUSES)[number];

const STATUS_RANK: Record<string, number> = Object.fromEntries(
  ORDER_EMAIL_STATUSES.map((s, i) => [s, i]),
);

/** True when moving forward in the ops lifecycle (or entering NEW from payment/legacy). */
export function isForwardOrderTransition(fromStatus: string, toStatus: string): boolean {
  if (fromStatus === toStatus) return false;
  if (!ORDER_EMAIL_STATUSES.includes(toStatus as OrderEmailStatus)) return false;
  const fromRank = STATUS_RANK[fromStatus];
  const toRank = STATUS_RANK[toStatus];
  if (fromRank == null) return true; // pending / legacy → ops status
  if (toRank == null) return false;
  return toRank > fromRank;
}

export interface OrderEmailContext {
  to: string;
  userName: string;
  status: OrderEmailStatus | string;
  uvOrderId?: string | null;
  amount?: number | null;
  currency?: string | null;
  trackingNumber?: string | null;
  shippingAddress?: string | null;
}

function fmtMoney(amount: number | null | undefined, currency = 'INR'): string {
  if (amount == null || !Number.isFinite(amount)) return '';
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `₹${Math.round(amount)}`;
  }
}

function firstName(name: string): string {
  const part = name.trim().split(/\s+/)[0];
  return part || 'there';
}

function metaRow(label: string, value: string): string {
  const { rule, muted, black } = EMAIL_BRAND;
  return `<tr>
    <td style="padding:8px 0;border-bottom:1px solid ${rule};font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:12px;color:${muted};width:38%;">${escapeHtml(label)}</td>
    <td style="padding:8px 0;border-bottom:1px solid ${rule};font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:13px;font-weight:600;color:${black};text-align:right;">${escapeHtml(value)}</td>
  </tr>`;
}

function orderDetailsBlock(ctx: OrderEmailContext): string {
  const rows: string[] = [];
  if (ctx.uvOrderId) rows.push(metaRow('Order', ctx.uvOrderId));
  if (ctx.amount != null) rows.push(metaRow('Amount', fmtMoney(ctx.amount, ctx.currency ?? 'INR')));
  if (ctx.trackingNumber) rows.push(metaRow('Tracking', ctx.trackingNumber));
  if (!rows.length) return '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 8px;border-collapse:collapse;">${rows.join('')}</table>`;
}

interface StageCopy {
  subject: string;
  eyebrow: string;
  headline: string;
  intro: string;
  paragraphs: string[];
  ctaLabel?: string;
}

function stageCopy(ctx: OrderEmailContext): StageCopy | null {
  const name = firstName(ctx.userName);
  const orderRef = ctx.uvOrderId ? ` (${ctx.uvOrderId})` : '';

  switch (ctx.status) {
    case 'NEW':
      return {
        subject: `Payment received — your kit is on its way${orderRef}`,
        eyebrow: 'Order confirmed',
        headline: `Thanks, ${name}. Payment received.`,
        intro: 'Your personalized 30-day kit order is confirmed and with our ops team.',
        paragraphs: [
          'We’ll email you at each step as we prepare, pack, and ship your sachets.',
          'You can follow progress anytime from your Uveraa dashboard.',
        ],
      };
    case 'IN_PROCESSING':
      return {
        subject: `We’re preparing your kit${orderRef}`,
        eyebrow: 'In processing',
        headline: 'Your kit is being prepared',
        intro: `Hi ${name} — our team has started processing your order.`,
        paragraphs: [
          'We’re reviewing your personalized stack and getting everything ready for packing.',
        ],
      };
    case 'PRINTED':
      return {
        subject: `Your kit labels are ready${orderRef}`,
        eyebrow: 'Labels printed',
        headline: 'Labels printed for your sachets',
        intro: `Hi ${name} — your order labels are printed and packing is next.`,
        paragraphs: [
          'Each daily sachet is labeled for your personalized plan so timing stays clear once your kit arrives.',
        ],
      };
    case 'PACKING':
      return {
        subject: `We’re packing your kit${orderRef}`,
        eyebrow: 'Packing',
        headline: 'Your kit is being packed',
        intro: `Hi ${name} — your 30 daily sachets are being packed with care.`,
        paragraphs: [
          'Quality checks come next, then we’ll get your kit ready for dispatch.',
        ],
      };
    case 'QC_PASSED':
      return {
        subject: `Quality check passed${orderRef}`,
        eyebrow: 'QC passed',
        headline: 'Your kit passed quality checks',
        intro: `Hi ${name} — we’ve verified your kit contents and packaging.`,
        paragraphs: [
          'Your order is moving to the final dispatch steps.',
        ],
      };
    case 'INVOICED':
      return {
        subject: `Your kit is cleared for dispatch${orderRef}`,
        eyebrow: 'Invoiced',
        headline: 'Order cleared for dispatch',
        intro: `Hi ${name} — paperwork is done and your kit is cleared for shipping.`,
        paragraphs: [
          'We’ll notify you as soon as it’s handed to our delivery partner.',
        ],
      };
    case 'READY_FOR_PICKUP':
      return {
        subject: `Your kit is ready for pickup${orderRef}`,
        eyebrow: 'Ready for pickup',
        headline: 'Ready for our delivery partner',
        intro: `Hi ${name} — your kit is packed and waiting for courier pickup.`,
        paragraphs: [
          'You’ll get another email with tracking once it ships.',
        ],
      };
    case 'SHIPPED':
      return {
        subject: ctx.trackingNumber
          ? `Your kit has shipped — tracking ${ctx.trackingNumber}`
          : `Your kit has shipped${orderRef}`,
        eyebrow: 'Shipped',
        headline: 'Your kit is on the way',
        intro: `Hi ${name} — your personalized kit has left our facility.`,
        paragraphs: [
          ctx.trackingNumber
            ? `Tracking number: ${ctx.trackingNumber}. Keep this handy to follow your delivery.`
            : 'Tracking details will appear in your dashboard when available.',
          ctx.shippingAddress
            ? `Shipping to: ${ctx.shippingAddress}`
            : 'We’re delivering to the address you confirmed at checkout.',
        ],
      };
    case 'DELIVERED':
      return {
        subject: `Your kit has been delivered${orderRef}`,
        eyebrow: 'Delivered',
        headline: 'Your kit has arrived',
        intro: `Hi ${name} — your 30-day kit should be with you now.`,
        paragraphs: [
          'When you’re ready, open your dashboard and start Day 1 of your personalized plan.',
          'Follow the timing on your sachet labels for best absorption.',
        ],
        ctaLabel: 'Start Day 1 in your dashboard',
      };
    case 'ACTIVE':
      return {
        subject: `Day 1 confirmed — your cycle is active${orderRef}`,
        eyebrow: 'Cycle active',
        headline: 'Your 30-day cycle is active',
        intro: `Hi ${name} — Day 1 is confirmed. Your personalized plan is underway.`,
        paragraphs: [
          'Use My Kit in your dashboard to track daily sachets and log how you feel.',
          'We’re with you through the full cycle.',
        ],
        ctaLabel: 'Open My Kit',
      };
    default:
      return null;
  }
}

function buildBodies(ctx: OrderEmailContext, copy: StageCopy): { html: string; text: string } {
  const { inkMid } = EMAIL_BRAND;
  const paragraphsHtml = copy.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 12px;font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:${inkMid};">${escapeHtml(p)}</p>`,
    )
    .join('');

  const html = renderBrandedEmail({
    eyebrow: copy.eyebrow,
    headline: copy.headline,
    intro: copy.intro,
    bodyHtml: `${paragraphsHtml}${orderDetailsBlock(ctx)}`,
    cta: {
      label: copy.ctaLabel ?? 'Open your dashboard',
      href: `${appBaseUrl()}/dashboard`,
    },
  });

  const text = [
    copy.headline,
    '',
    copy.intro,
    '',
    ...copy.paragraphs,
    '',
    ctx.uvOrderId ? `Order: ${ctx.uvOrderId}` : null,
    ctx.amount != null ? `Amount: ${fmtMoney(ctx.amount, ctx.currency ?? 'INR')}` : null,
    ctx.trackingNumber ? `Tracking: ${ctx.trackingNumber}` : null,
    '',
    `Dashboard: ${appBaseUrl()}/dashboard`,
    plainTextSignOff(),
  ]
    .filter((line) => line != null)
    .join('\n');

  return { html, text };
}

/**
 * Send a lifecycle email for an order status. No-ops if status has no template
 * or `to` is empty. Never throws to callers — logs and returns false on failure.
 */
export async function sendOrderLifecycleEmail(ctx: OrderEmailContext): Promise<boolean> {
  const to = ctx.to?.trim();
  if (!to) return false;

  const copy = stageCopy(ctx);
  if (!copy) return false;

  const { html, text } = buildBodies(ctx, copy);

  try {
    await sendEmail({
      to,
      from: FROM,
      subject: copy.subject,
      html,
      text,
    });
    return true;
  } catch (err) {
    console.error('[orderLifecycleEmail] send failed:', err);
    return false;
  }
}

/**
 * Resolve user email + order fields and send for a status transition.
 * Safe to fire-and-forget via setImmediate.
 */
export async function notifyUserOrderStatusEmail(input: {
  userId: string;
  status: string;
  orderId?: string;
  uvOrderId?: string | null;
  amount?: number | null;
  currency?: string | null;
  trackingNumber?: string | null;
  shippingAddress?: string | null;
  userName?: string | null;
  userEmail?: string | null;
}): Promise<boolean> {
  if (!ORDER_EMAIL_STATUSES.includes(input.status as OrderEmailStatus)) {
    return false;
  }

  let email = input.userEmail?.trim() || null;
  let name = input.userName?.trim() || null;
  let uvOrderId = input.uvOrderId ?? null;
  let amount = input.amount ?? null;
  let currency = input.currency ?? 'INR';
  let trackingNumber = input.trackingNumber ?? null;
  let shippingAddress = input.shippingAddress ?? null;

  if (!email || !name || input.orderId) {
    const { prisma } = await import('@/lib/prisma/db');
    if (input.orderId) {
      const order = await prisma.order.findUnique({
        where: { id: input.orderId },
        include: { user: { select: { name: true, email: true } } },
      });
      if (!order) return false;
      email = email || order.user.email;
      name = name || order.user.name;
      uvOrderId = uvOrderId ?? order.uvOrderId;
      amount = amount ?? order.amount;
      currency = currency || order.currency;
      trackingNumber = trackingNumber ?? order.trackingNumber;
      shippingAddress = shippingAddress ?? order.shippingAddress;
    } else {
      const user = await prisma.user.findUnique({
        where: { id: input.userId },
        select: { name: true, email: true },
      });
      if (!user) return false;
      email = email || user.email;
      name = name || user.name;
    }
  }

  if (!email) {
    console.log(`[orderLifecycleEmail] skip ${input.status}: no email for user ${input.userId}`);
    return false;
  }

  return sendOrderLifecycleEmail({
    to: email,
    userName: name || 'there',
    status: input.status,
    uvOrderId,
    amount,
    currency,
    trackingNumber,
    shippingAddress,
  });
}

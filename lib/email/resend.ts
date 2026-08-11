import { Resend } from 'resend';
import type { Prisma } from '@prisma/client';

const resend = new Resend(process.env.RESEND_API_KEY);

export interface SendEmailOptions {
  to: string | string[];
  subject: string;
  text?: string;
  html?: string;
  from?: string;
  /** e.g. order_SHIPPED, admin_new_ipd — shown in admin email logs */
  templateKey?: string;
  userId?: string;
  orderId?: string;
  /** Extra context stored on the log row (status, uvOrderId, etc.) */
  meta?: Record<string, unknown>;
}

async function persistEmailLog(input: {
  to: string[];
  primaryTo: string;
  from: string;
  subject: string;
  html?: string;
  text?: string;
  templateKey?: string;
  userId?: string;
  orderId?: string;
  meta?: Record<string, unknown>;
  resendId?: string | null;
  success: boolean;
  errorMessage?: string | null;
}) {
  try {
    const { prisma } = await import('@/lib/prisma/db');
    await prisma.emailLog.create({
      data: {
        to: input.to,
        primaryTo: input.primaryTo,
        from: input.from,
        subject: input.subject,
        html: input.html ?? null,
        text: input.text ?? null,
        templateKey: input.templateKey ?? null,
        userId: input.userId ?? null,
        orderId: input.orderId ?? null,
        meta: (input.meta as Prisma.InputJsonValue | undefined) ?? undefined,
        resendId: input.resendId ?? null,
        success: input.success,
        errorMessage: input.errorMessage ?? null,
      },
    });
  } catch (err) {
    console.error('[emailLog] failed to persist:', err);
  }
}

export async function sendEmail({
  to,
  subject,
  text,
  html,
  from = 'info@uveraa.com',
  templateKey,
  userId,
  orderId,
  meta,
}: SendEmailOptions) {
  const toArray = (Array.isArray(to) ? to : [to])
    .map((e) => e.trim())
    .filter(Boolean);
  const primaryTo = (toArray[0] ?? '').toLowerCase();

  const logBase = {
    to: toArray,
    primaryTo,
    from,
    subject,
    html,
    text,
    templateKey,
    userId,
    orderId,
    meta,
  };

  try {
    if (toArray.length === 0) {
      throw new Error('No recipients');
    }

    // Build payload with only defined fields
    const payload: any = {
      from,
      to: toArray,
      subject,
    };

    if (html) {
      payload.html = html;
    }
    if (text) {
      payload.text = text;
    }

    const response = await resend.emails.send(payload);

    if (response.error) {
      throw new Error(`Resend error: ${response.error.message}`);
    }

    const resendId = response.data?.id ?? null;
    await persistEmailLog({ ...logBase, resendId, success: true });

    return { success: true as const, id: resendId ?? undefined };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('Email send failed:', errorMessage);
    await persistEmailLog({ ...logBase, success: false, errorMessage });
    throw error;
  }
}

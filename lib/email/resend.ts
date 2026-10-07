import { Resend } from 'resend';
import type { Prisma } from '@prisma/client';
import { isMessageTypeAllowed, type MessageType } from '@/lib/messaging/messagePreferences';
import { isDevAllowedEmail, isDevSafeMode, logDevSafeModeBlock } from '@/lib/env/devSafeMode';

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
  /** Gate this send behind the recipient's per-type preference. */
  messageType?: MessageType;
  /** Where a reply should go, for mail sent on someone else's behalf (e.g. the contact form). */
  replyTo?: string;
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
  messageType,
  replyTo,
}: SendEmailOptions): Promise<{ success: true; id?: string; skipped?: boolean }> {
  let toArray = (Array.isArray(to) ? to : [to])
    .map((e) => e.trim())
    .filter(Boolean);

  if (isDevSafeMode()) {
    const devAllowed = toArray.filter((addr) => isDevAllowedEmail(addr));
    if (devAllowed.length === 0) {
      logDevSafeModeBlock('email_send', { to: toArray, subject, templateKey });
      return { success: true as const, skipped: true as const, id: undefined };
    }
    toArray = devAllowed;
  }

  if (messageType) {
    const allowedFlags = await Promise.all(
      toArray.map((addr) => isMessageTypeAllowed(addr, 'email', messageType)),
    );
    const filtered = toArray.filter((_, i) => allowedFlags[i]);
    if (filtered.length === 0) {
      console.log('[email] Skipped send — recipient preferences block this message type', {
        to: toArray,
        messageType,
        subject,
      });
      return { success: true as const, skipped: true as const, id: undefined };
    }
    toArray = filtered;
  }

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
    if (replyTo) {
      payload.replyTo = replyTo;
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

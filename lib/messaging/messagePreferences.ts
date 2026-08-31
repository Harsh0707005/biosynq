import { prisma } from '@/lib/prisma/db';

/** Canonical message types that can be gated per recipient + channel. */
export const MESSAGE_TYPES = [
  'orderLifecycle',
  'bloodTest',
  'medicineReminder',
  'ipd',
  'ops',
  'adminAlert',
] as const;

export type MessageType = (typeof MESSAGE_TYPES)[number];

export const MESSAGE_TYPE_LABELS: Record<MessageType, string> = {
  orderLifecycle: 'Order lifecycle',
  bloodTest: 'Blood test',
  medicineReminder: 'Medicine reminders',
  ipd: 'IPD',
  ops: 'Ops',
  adminAlert: 'Admin alerts',
};

export const MESSAGE_TYPE_DESCRIPTIONS: Record<MessageType, string> = {
  orderLifecycle: 'Payment confirmations, shipped and delivered updates',
  bloodTest: 'Bookings, reschedules, cancellations and report uploads',
  medicineReminder: 'Daily dose and adherence reminders',
  ipd: 'New IPD alerts, health reports, tracker endings',
  ops: 'New paid orders and fulfilment alerts',
  adminAlert: 'Internal admin notifications',
};

export type MessageChannel = 'whatsapp' | 'email';

/** Canonical key: +91XXXXXXXXXX for phones, lowercase trimmed for emails. */
export function normalizeRecipientKey(recipient: string, channel: MessageChannel): string {
  const value = recipient.trim();
  if (channel === 'email') return value.toLowerCase();
  const digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return `+91${digits.slice(2)}`;
  if (digits.length === 10) return `+91${digits}`;
  return digits ? `+${digits}` : value;
}

/**
 * Whether a recipient may receive `type` on `channel`.
 * No preference row → all types allowed (backwards compatible).
 */
export async function isMessageTypeAllowed(
  recipient: string,
  channel: MessageChannel,
  type: MessageType,
): Promise<boolean> {
  const key = normalizeRecipientKey(recipient, channel);
  const row = await prisma.recipientMessagePreference.findUnique({
    where: { recipient_channel: { recipient: key, channel } },
  });
  if (!row) return true;
  return row[type] !== false;
}

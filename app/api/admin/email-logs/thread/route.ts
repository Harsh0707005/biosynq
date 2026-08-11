import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';

/**
 * Messages in one email thread (by primary recipient).
 * GET /api/admin/email-logs/thread?to=user@example.com
 */
export async function GET(req: NextRequest) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const primaryTo = (req.nextUrl.searchParams.get('to') ?? '').toLowerCase().trim();
  if (!primaryTo) {
    return NextResponse.json({ error: 'Missing recipient (to)' }, { status: 400 });
  }

  const limit = Math.min(
    200,
    Math.max(10, parseInt(req.nextUrl.searchParams.get('limit') || '100', 10)),
  );

  const messages = await prisma.emailLog.findMany({
    where: { primaryTo },
    orderBy: { createdAt: 'asc' },
    take: limit,
    include: {
      user: { select: { id: true, name: true, email: true, phoneNumber: true } },
      order: { select: { id: true, uvOrderId: true, status: true } },
    },
  });

  // Only trust an explicitly linked userId on a log row — never invent a name
  // by looking up User.email (admin/internal recipients often aren't users).
  const linked = messages.find((m) => m.user)?.user ?? null;
  const contactName =
    linked?.email && linked.email.toLowerCase() === primaryTo ? linked.name : null;

  return NextResponse.json({
    thread: {
      primaryTo,
      contactName,
      contact: contactName ? linked : null,
      messages: messages.map((m) => ({
        id: m.id,
        to: m.to,
        from: m.from,
        subject: m.subject,
        html: m.html,
        text: m.text,
        templateKey: m.templateKey,
        success: m.success,
        errorMessage: m.errorMessage,
        resendId: m.resendId,
        meta: m.meta,
        userId: m.userId,
        orderId: m.orderId,
        user: m.user,
        order: m.order,
        createdAt: m.createdAt.toISOString(),
      })),
    },
  });
}

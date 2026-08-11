import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import { Prisma } from '@prisma/client';

/**
 * List email "conversations" — one row per primary recipient, newest first.
 * GET /api/admin/email-logs?q=&page=&limit=
 */
export async function GET(req: NextRequest) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = req.nextUrl;
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
  const limit = Math.min(100, Math.max(10, parseInt(searchParams.get('limit') || '40', 10)));
  const search = searchParams.get('q')?.trim() ?? '';

  const where: Prisma.EmailLogWhereInput = search
    ? {
        OR: [
          { primaryTo: { contains: search.toLowerCase(), mode: 'insensitive' } },
          { subject: { contains: search, mode: 'insensitive' } },
          { templateKey: { contains: search, mode: 'insensitive' } },
          { user: { name: { contains: search, mode: 'insensitive' } } },
          { user: { email: { contains: search, mode: 'insensitive' } } },
        ],
      }
    : {};

  const grouped = await prisma.emailLog.groupBy({
    by: ['primaryTo'],
    where,
    _count: { id: true },
    _max: { createdAt: true },
    orderBy: { _max: { createdAt: 'desc' } },
    skip: (page - 1) * limit,
    take: limit,
  });

  const totalGroups = await prisma.emailLog.groupBy({
    by: ['primaryTo'],
    where,
  });

  const primaryTos = grouped.map((g) => g.primaryTo);

  const latestLogs =
    primaryTos.length === 0
      ? []
      : await prisma.emailLog.findMany({
          where: { primaryTo: { in: primaryTos } },
          orderBy: { createdAt: 'desc' },
          include: {
            user: { select: { id: true, name: true, email: true, phoneNumber: true } },
          },
        });

  const latestByTo = new Map<string, (typeof latestLogs)[number]>();
  for (const log of latestLogs) {
    if (!latestByTo.has(log.primaryTo)) latestByTo.set(log.primaryTo, log);
  }

  const countByTo = new Map(grouped.map((g) => [g.primaryTo, g._count.id]));
  const maxAtByTo = new Map(
    grouped.map((g) => [g.primaryTo, g._max.createdAt ?? new Date()]),
  );

  const threads = primaryTos.map((primaryTo) => {
    const latest = latestByTo.get(primaryTo);
    const preview =
      latest?.text?.replace(/\s+/g, ' ').trim().slice(0, 120) ||
      latest?.subject ||
      '';
    return {
      primaryTo,
      messageCount: countByTo.get(primaryTo) ?? 0,
      lastMessageAt: (maxAtByTo.get(primaryTo) ?? new Date()).toISOString(),
      latest: latest
        ? {
            id: latest.id,
            subject: latest.subject,
            templateKey: latest.templateKey,
            success: latest.success,
            preview,
            createdAt: latest.createdAt.toISOString(),
          }
        : null,
      user: latest?.user?.email &&
        latest.user.email.toLowerCase() === primaryTo
        ? {
            id: latest.user.id,
            name: latest.user.name,
            email: latest.user.email,
            phoneNumber: latest.user.phoneNumber,
          }
        : null,
    };
  });

  return NextResponse.json({
    threads,
    total: totalGroups.length,
    page,
    limit,
    pages: Math.ceil(totalGroups.length / limit) || 1,
  });
}

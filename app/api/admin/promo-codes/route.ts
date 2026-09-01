import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { Prisma } from '@prisma/client';
import { parsePromoEligibility } from '@/lib/payment/promoEligibility';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
  if (!token) return false;
  const expected = createHash('sha256')
    .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
    .digest('hex');
  return token === expected;
}

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!isAdminAuthed(token)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const promoCodes = await prisma.promoCode.findMany({
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      code: true,
      type: true,
      value: true,
      isActive: true,
      maxUses: true,
      usedCount: true,
      expiresAt: true,
      eligibleMonth1: true,
      eligibleMonth2: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ promoCodes });
}

export async function POST(req: NextRequest) {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!isAdminAuthed(token)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    const type = body?.type === 'FIXED' ? 'FIXED' : 'PERCENT';
    const value = Number(body?.value);
    const isActive = body?.isActive !== false;
    const maxUsesRaw = body?.maxUses;
    const maxUses =
      maxUsesRaw === null || maxUsesRaw === undefined
        ? null
        : Number.isInteger(maxUsesRaw)
          ? maxUsesRaw
          : Number.isInteger(Number(maxUsesRaw))
            ? Number(maxUsesRaw)
            : NaN;
    const expiresAtRaw = body?.expiresAt;
    const { eligibleMonth1, eligibleMonth2 } = parsePromoEligibility(body ?? {});

    if (!code) {
      return NextResponse.json({ error: 'Promo code is required' }, { status: 400 });
    }
    if (!/^[A-Z0-9_-]{3,40}$/.test(code)) {
      return NextResponse.json(
        { error: 'Promo code can only contain A-Z, 0-9, _ and - (3-40 chars).' },
        { status: 400 },
      );
    }
    if (!Number.isFinite(value) || value <= 0) {
      return NextResponse.json({ error: 'Promo value must be greater than 0' }, { status: 400 });
    }
    if (type === 'PERCENT' && value > 100) {
      return NextResponse.json({ error: 'Percent promo cannot exceed 100' }, { status: 400 });
    }
    if (maxUsesRaw !== null && maxUsesRaw !== undefined) {
      if (!Number.isInteger(maxUses) || (maxUses as number) < 1) {
        return NextResponse.json({ error: 'maxUses must be an integer >= 1' }, { status: 400 });
      }
    }
    let expiresAt: Date | null = null;
    if (expiresAtRaw !== null && expiresAtRaw !== undefined && expiresAtRaw !== '') {
      const parsed = new Date(expiresAtRaw);
      if (Number.isNaN(parsed.getTime())) {
        return NextResponse.json({ error: 'Invalid expiry date' }, { status: 400 });
      }
      if (parsed <= new Date()) {
        return NextResponse.json({ error: 'Expiry must be in the future' }, { status: 400 });
      }
      expiresAt = parsed;
    }

    const promoCode = await prisma.promoCode.create({
      data: {
        code,
        type,
        value,
        isActive,
        maxUses: maxUses as number | null,
        expiresAt,
        eligibleMonth1,
        eligibleMonth2,
      },
      select: {
        id: true,
        code: true,
        type: true,
        value: true,
        isActive: true,
        maxUses: true,
        usedCount: true,
        expiresAt: true,
        eligibleMonth1: true,
        eligibleMonth2: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ success: true, promoCode }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ error: 'Promo code already exists' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

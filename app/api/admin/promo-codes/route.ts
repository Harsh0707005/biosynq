import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { Prisma } from '@prisma/client';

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

    const promoCode = await prisma.promoCode.create({
      data: {
        code,
        type,
        value,
        isActive,
      },
      select: {
        id: true,
        code: true,
        type: true,
        value: true,
        isActive: true,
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

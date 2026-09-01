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

const promoSelect = {
  id: true,
  code: true,
  type: true,
  value: true,
  isActive: true,
  eligibleMonth1: true,
  eligibleMonth2: true,
  createdAt: true,
} as const;

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!isAdminAuthed(token)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;

  try {
    const body = await req.json();
    const updateData: Prisma.PromoCodeUpdateInput = {};

    if (typeof body?.code === 'string') {
      const code = body.code.trim().toUpperCase();
      if (!code) {
        return NextResponse.json({ error: 'Promo code is required' }, { status: 400 });
      }
      if (!/^[A-Z0-9_-]{3,40}$/.test(code)) {
        return NextResponse.json(
          { error: 'Promo code can only contain A-Z, 0-9, _ and - (3-40 chars).' },
          { status: 400 },
        );
      }
      updateData.code = code;
    }

    if (body?.type !== undefined) {
      if (body.type !== 'PERCENT' && body.type !== 'FIXED') {
        return NextResponse.json({ error: 'Promo type must be PERCENT or FIXED' }, { status: 400 });
      }
      updateData.type = body.type;
    }

    if (body?.value !== undefined) {
      const value = Number(body.value);
      if (!Number.isFinite(value) || value <= 0) {
        return NextResponse.json({ error: 'Promo value must be greater than 0' }, { status: 400 });
      }
      updateData.value = value;
    }

    if (typeof body?.isActive === 'boolean') {
      updateData.isActive = body.isActive;
    }

    if (body?.eligibleMonth1 !== undefined || body?.eligibleMonth2 !== undefined) {
      const { eligibleMonth1, eligibleMonth2 } = parsePromoEligibility(body ?? {});
      updateData.eligibleMonth1 = eligibleMonth1;
      updateData.eligibleMonth2 = eligibleMonth2;
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
    }

    // Cross-validate percent vs value when either field is changing
    const existing = await prisma.promoCode.findUnique({
      where: { id },
      select: { type: true, value: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Promo code not found' }, { status: 404 });
    }

    const nextType = typeof updateData.type === 'string' ? updateData.type : existing.type;
    const nextValue = typeof updateData.value === 'number' ? updateData.value : existing.value;
    if (nextType === 'PERCENT' && nextValue > 100) {
      return NextResponse.json({ error: 'Percent promo cannot exceed 100' }, { status: 400 });
    }

    const promoCode = await prisma.promoCode.update({
      where: { id },
      data: updateData,
      select: promoSelect,
    });

    return NextResponse.json({ success: true, promoCode });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        return NextResponse.json({ error: 'Promo code already exists' }, { status: 409 });
      }
      if (error.code === 'P2025') {
        return NextResponse.json({ error: 'Promo code not found' }, { status: 404 });
      }
    }
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

/** Soft-delete via isActive=false so Order.promoCodeId and past order history stay intact. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!isAdminAuthed(token)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;

  try {
    const promoCode = await prisma.promoCode.update({
      where: { id },
      data: { isActive: false },
      select: promoSelect,
    });

    return NextResponse.json({ success: true, promoCode });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return NextResponse.json({ error: 'Promo code not found' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

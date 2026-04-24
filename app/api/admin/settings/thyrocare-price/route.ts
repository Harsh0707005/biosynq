import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import {
  DEFAULT_THYROCARE_PRICE_INR,
  getThyrocarePriceInr,
  setThyrocarePriceInr,
} from '@/lib/settings/thyrocarePrice';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
  if (!token) return false;
  const expected = createHash('sha256')
    .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
    .digest('hex');
  return token === expected;
}

async function assertAdmin() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  return isAdminAuthed(token);
}

export async function GET() {
  if (!(await assertAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const priceInr = await getThyrocarePriceInr();
  return NextResponse.json({
    priceInr,
    defaultPriceInr: DEFAULT_THYROCARE_PRICE_INR,
  });
}

export async function PATCH(req: NextRequest) {
  if (!(await assertAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  const requested = Number(body?.priceInr);
  if (!Number.isFinite(requested) || requested <= 0) {
    return NextResponse.json({ error: 'Invalid price' }, { status: 400 });
  }
  const rounded = Math.round(requested);
  await setThyrocarePriceInr(rounded);
  return NextResponse.json({ success: true, priceInr: rounded });
}

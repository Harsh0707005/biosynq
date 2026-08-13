import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { getRapidShypShippingCharge } from '@/lib/ops/shippingRates';

/** Estimated RapidShyp shipping charge (cheapest serviceable courier) for an ops order. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const charge = await getRapidShypShippingCharge(id);
  return NextResponse.json(charge);
}

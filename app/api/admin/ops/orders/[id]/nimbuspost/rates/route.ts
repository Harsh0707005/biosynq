import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/adminSession';
import { getNimbusPostShippingCharge } from '@/lib/ops/shippingRates';

function positiveQueryNumber(v: string | null): number | undefined {
  if (v == null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Estimated NimbusPost shipping charge + courier options for an ops order. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const sp = req.nextUrl.searchParams;
  const charge = await getNimbusPostShippingCharge(id, {
    packageWeight: positiveQueryNumber(sp.get('packageWeight')),
    packageLength: positiveQueryNumber(sp.get('packageLength')),
    packageBreadth: positiveQueryNumber(sp.get('packageBreadth')),
    packageHeight: positiveQueryNumber(sp.get('packageHeight')),
  });
  return NextResponse.json(charge);
}

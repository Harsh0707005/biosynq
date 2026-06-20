import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getAdminSession } from '@/lib/auth/adminSession';
import { FALLBACK_CONFIG, type PricingConfig } from '@/lib/pricing/pricingConfig';

const CONFIG_KEYS: (keyof PricingConfig)[] = [
  'SHIPPING_COST', 'PACKAGING_COST', 'GATEWAY_RATE', 'GST_RATE',
  'CM_FLOOR', 'TARGET_CM', 'PREMIUM_MULTIPLIER', 'MAX_PRICE_RATIO',
  'RESET_DEPOSIT', 'RESET_DISCOUNT',
];

function validate(raw: Record<string, unknown>): PricingConfig | null {
  const result = {} as PricingConfig;
  for (const k of CONFIG_KEYS) {
    const v = Number(raw[k]);
    if (!Number.isFinite(v) || v <= 0) return null;
    result[k] = v;
  }
  return result;
}

// GET — returns the current override (or null if none) + fallback values
export async function GET() {
  if (!(await getAdminSession())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const row = await prisma.pricingConfigOverride.findUnique({ where: { id: 'singleton' } });
  return NextResponse.json({
    override: row ? (row.data as unknown as PricingConfig) : null,
    updatedAt: row?.updatedAt ?? null,
    fallback: FALLBACK_CONFIG,
  });
}

// PUT — save admin override
export async function PUT(req: NextRequest) {
  if (!(await getAdminSession())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json() as Record<string, unknown>;
  const config = validate(body);
  if (!config) {
    return NextResponse.json({ error: 'Invalid config — all fields must be positive numbers' }, { status: 400 });
  }

  const row = await prisma.pricingConfigOverride.upsert({
    where: { id: 'singleton' },
    create: { id: 'singleton', data: config as object },
    update: { data: config as object },
  });

  return NextResponse.json({ success: true, override: row.data, updatedAt: row.updatedAt });
}

// DELETE — clear override (revert to AI rulebook)
export async function DELETE() {
  if (!(await getAdminSession())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await prisma.pricingConfigOverride.deleteMany({ where: { id: 'singleton' } });
  return NextResponse.json({ success: true });
}

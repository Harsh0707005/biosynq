import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { getCurrentKitPricing } from '@/lib/pricing/getCurrentKitPricing';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const p = await getCurrentKitPricing(session.userId);

    return NextResponse.json({
      price: p.price,
      tier: p.tier,
      comparisonItems: p.comparisonItems,
      totalSeparatePrice: p.totalSeparatePrice,
      savingsPercent: p.savingsPercent,
      cogsMonthly: p.cogsMonthly,
      cbv: p.cbv,
      stackCount: p.stackCount,
    });
  } catch (error) {
    console.error('Error fetching current pricing:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}

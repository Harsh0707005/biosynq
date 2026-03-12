import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { getSession } from '@/lib/session';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Try to read latest IPD with pricing for this user
    const ipd = await prisma.iPD.findFirst({
      where: { userId: session.userId },
      orderBy: { version: 'desc' },
    });

    const pricing = (ipd?.pricing ?? null) as
      | {
          price?: number;
          finalTier?: 'Baseline' | 'Priority' | 'Complex' | 'Critical';
        }
      | null;

    // Fallback to Baseline tier and ₹1,999 if no pricing computed yet
    const price =
      typeof pricing?.price === 'number' && pricing.price > 0
        ? pricing.price
        : 1999;

    const tier =
      pricing?.finalTier && ['Baseline', 'Priority', 'Complex', 'Critical'].includes(pricing.finalTier)
        ? pricing.finalTier
        : 'Baseline';

    return NextResponse.json({
      price,
      tier,
    });
  } catch (error) {
    console.error('Error fetching current pricing:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}


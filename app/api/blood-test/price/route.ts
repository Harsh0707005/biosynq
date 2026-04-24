import { NextResponse } from 'next/server';
import {
  DEFAULT_THYROCARE_PRICE_INR,
  getThyrocarePriceInr,
} from '@/lib/settings/thyrocarePrice';

export async function GET() {
  try {
    const priceInr = await getThyrocarePriceInr();
    return NextResponse.json({
      priceInr,
      defaultPriceInr: DEFAULT_THYROCARE_PRICE_INR,
    });
  } catch (error) {
    console.error('Error fetching Thyrocare price:', error);
    return NextResponse.json(
      {
        priceInr: DEFAULT_THYROCARE_PRICE_INR,
        defaultPriceInr: DEFAULT_THYROCARE_PRICE_INR,
      },
      { status: 200 },
    );
  }
}

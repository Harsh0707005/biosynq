import { NextResponse } from 'next/server';
import {
  ensureSkuMasterLoaded,
  getSkuMasterSourcePath,
} from '@/lib/pricing/skuMasterServer';

/** SKU master rows from Excel — used by admin IPD view (client) and tooling. */
export async function GET() {
  try {
    const master = await ensureSkuMasterLoaded();
    const skus = Object.values(master);
    return NextResponse.json({
      skusByCode: master,
      skus,
      count: skus.length,
      sourcePath: getSkuMasterSourcePath(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load SKU master';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

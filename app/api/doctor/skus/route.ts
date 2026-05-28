import { NextResponse } from 'next/server';
import { ensureSkuMasterLoaded } from '@/lib/pricing/skuMaster';
import { getAuthenticatedDoctor } from '@/lib/auth/doctorSession';

// GET /api/doctor/skus — list all available SKUs for stack editing
export async function GET() {
    const doctor = await getAuthenticatedDoctor();
    if (!doctor) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const master = await ensureSkuMasterLoaded();
    const skus = Object.values(master).map(s => ({
        skuCode: s.skuCode,
        displayName: s.displayName,
        internalName: s.internalName,
        subText: s.subText,
        costType: s.costType,
        defaultDailyUnits: s.defaultDailyUnits,
    }));

    return NextResponse.json({ skus });
}

import { NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { SKU_MASTER } from '@/lib/pricing/skuMaster';

const DOCTOR_PASSWORD = process.env.DOCTOR_PASSWORD || 'uveraa-doctor-2024';
const COOKIE_NAME = 'doctor_session';

function isDoctorAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(DOCTOR_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

// GET /api/doctor/skus — list all available SKUs for stack editing
export async function GET() {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isDoctorAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const skus = Object.values(SKU_MASTER).map(s => ({
        skuCode: s.skuCode,
        displayName: s.displayName,
        internalName: s.internalName,
        subText: s.subText,
        costType: s.costType,
        defaultDailyUnits: s.defaultDailyUnits,
    }));

    return NextResponse.json({ skus });
}

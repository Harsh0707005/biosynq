import { NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { warmPricingConfig, getPricingConfigSync } from '@/lib/pricing/pricingConfig';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

// POST /api/admin/openai-files/reload-pricing
// Forces an immediate re-read of the latest PRICING_RULEBOOK from OpenAI,
// bypassing the 24h in-memory cache. Call this after uploading a new rulebook.
export async function POST() {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await warmPricingConfig();

    const config = getPricingConfigSync();
    return NextResponse.json({ success: true, config });
}

import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { generateMagicLink } from '@/lib/whatsapp/journey/magicLink';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
    if (!token) return false;
    const expected = createHash('sha256')
        .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
    return token === expected;
}

export async function POST(req: NextRequest) {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!isAdminAuthed(token)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let phoneNumber: string;
    let linkType: string;
    try {
        const body = await req.json();
        phoneNumber = (body.phoneNumber ?? '').trim().replace(/\D/g, '');
        linkType = body.type === 'dashboard' ? 'dashboard' : 'questionnaire';
    } catch {
        return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    if (!phoneNumber || phoneNumber.length < 10) {
        return NextResponse.json({ error: 'A valid phone number is required' }, { status: 400 });
    }

    // Normalise to E.164 (Indian numbers without country code get +91 prepended)
    const e164 = phoneNumber.startsWith('91') && phoneNumber.length === 12
        ? `+${phoneNumber}`
        : phoneNumber.length === 10
            ? `+91${phoneNumber}`
            : `+${phoneNumber}`;

    const linkToken = await generateMagicLink(e164, 'admin-generated');

    const base = process.env.NEXTAUTH_URL?.replace(/\/$/, '') || 'https://uveraa.com';
    const link = linkType === 'dashboard'
        ? `${base}/api/auth/whatsapp-link/${linkToken}?to=dashboard`
        : `${base}/api/auth/whatsapp-link/${linkToken}`;

    return NextResponse.json({ link, token: linkToken });
}

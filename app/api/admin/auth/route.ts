import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'biosynq-admin-2024';
const COOKIE_NAME = 'admin_session';

function computeToken(password: string): string {
    return createHash('sha256')
        .update(password + (process.env.NEXTAUTH_SECRET || 'biosynq-secret'))
        .digest('hex');
}

export async function POST(req: NextRequest) {
    try {
        const { password } = await req.json();

        if (!password || password !== ADMIN_PASSWORD) {
            return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
        }

        const token = computeToken(ADMIN_PASSWORD);

        const response = NextResponse.json({ success: true });
        response.cookies.set(COOKIE_NAME, token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 7, // 7 days
            path: '/',
        });

        return response;
    } catch {
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

export async function GET() {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    const expectedToken = computeToken(ADMIN_PASSWORD);

    if (!token || token !== expectedToken) {
        return NextResponse.json({ authenticated: false }, { status: 401 });
    }

    return NextResponse.json({ authenticated: true });
}

export async function DELETE() {
    const response = NextResponse.json({ success: true });
    response.cookies.delete(COOKIE_NAME);
    return response;
}

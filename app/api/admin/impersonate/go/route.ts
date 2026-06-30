import { NextRequest, NextResponse } from 'next/server';
import { validateSession } from '@/lib/session';

// Receives a session token via query param, sets the session cookie, and
// redirects to the user dashboard — enabling admin impersonation in a new tab.
export async function GET(req: NextRequest) {
    const token = req.nextUrl.searchParams.get('token');
    if (!token) {
        return new NextResponse('Missing token', { status: 400 });
    }

    const session = await validateSession(token);
    if (!session) {
        return new NextResponse('Invalid or expired session token', { status: 401 });
    }

    const base = process.env.NEXTAUTH_URL?.replace(/\/$/, '') || 'https://uveraa.com';
    const response = NextResponse.redirect(`${base}/dashboard`);
    response.cookies.set('session_token', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 30,
        path: '/',
    });
    return response;
}

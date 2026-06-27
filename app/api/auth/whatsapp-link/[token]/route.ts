import { NextRequest, NextResponse } from 'next/server';
import { consumeMagicLink } from '@/lib/whatsapp/journey/magicLink';
import { createSession } from '@/lib/session';
import { logAppError } from '@/lib/logging/appErrorLog';

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ token: string }> }
) {
    try {
        const { token } = await params;
        const to = req.nextUrl.searchParams.get('to');
        const result = await consumeMagicLink(token);

        const base = process.env.NEXTAUTH_URL?.replace(/\/$/, '') || 'https://uveraa.com';

        if (!result.ok) {
            const messages: Record<string, string> = {
                not_found: 'This link is invalid.',
                expired: 'This link has expired. Please request a new one via WhatsApp.',
                used: 'This link has already been used.',
                no_user: 'Account not found. Please sign up first.',
            };
            return NextResponse.redirect(
                `${base}/start?error=${encodeURIComponent(messages[result.reason] ?? 'Invalid link')}`
            );
        }

        const { session: _session, token: sessionToken } = await createSession(result.userId);

        const destination =
            to === 'dashboard' && !result.isNewUser
                ? `${base}/dashboard`
                : `${base}/start?from=whatsapp`;

        const response = NextResponse.redirect(destination);
        response.cookies.set('session_token', sessionToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 30,
            path: '/',
        });

        return response;
    } catch (error) {
        logAppError('auth.whatsapp_link', error);
        return NextResponse.redirect(new URL('/start', req.url));
    }
}

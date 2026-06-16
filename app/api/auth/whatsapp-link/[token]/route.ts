import { NextRequest, NextResponse } from 'next/server';
import { consumeMagicLink } from '@/lib/whatsapp/journey/magicLink';
import { createSession } from '@/lib/session';
import { logAppError } from '@/lib/logging/appErrorLog';

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ token: string }> }
) {
    try {
        const { token } = await params;
        const result = await consumeMagicLink(token);

        if (!result.ok) {
            const messages: Record<string, string> = {
                not_found: 'This link is invalid.',
                expired: 'This link has expired. Please request a new one via WhatsApp.',
                used: 'This link has already been used.',
                no_user: 'Account not found. Please sign up first.',
            };
            return NextResponse.redirect(
                new URL(`/start?error=${encodeURIComponent(messages[result.reason] ?? 'Invalid link')}`, _req.url)
            );
        }

        const { session: _session, token: sessionToken } = await createSession(result.userId);

        const response = NextResponse.redirect(new URL('/quiz', _req.url));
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
        return NextResponse.redirect(new URL('/start', _req.url));
    }
}

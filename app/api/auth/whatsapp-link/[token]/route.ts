import { NextRequest, NextResponse } from 'next/server';
import { consumeMagicLink } from '@/lib/whatsapp/journey/magicLink';
import {
    resolveFunnelDestination,
    withBloodTestTab,
    FUNNEL_DESTINATION_PATHS,
    type BloodTestTab,
} from '@/lib/whatsapp/journey/funnelDestination';
import { createSession } from '@/lib/session';
import { logAppError } from '@/lib/logging/appErrorLog';

// schedule_bloodwork's two buttons both run the smart waterfall, but each wants a
// different blood-test tab pre-selected if that's where the recipient lands.
const SMART_BLOOD_TEST_TAB_BY_TO: Record<string, BloodTestTab> = {
    smart_schedule: 'schedule',
    smart_upload: 'upload',
};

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

        let destination: string;
        const bloodTestTab = to ? SMART_BLOOD_TEST_TAB_BY_TO[to] : undefined;
        if (to === 'smart' || bloodTestTab) {
            const stage = await resolveFunnelDestination(result.userId);
            const path = bloodTestTab
                ? withBloodTestTab(FUNNEL_DESTINATION_PATHS[stage], stage, bloodTestTab)
                : FUNNEL_DESTINATION_PATHS[stage];
            destination = `${base}${path}`;
        } else if (to === 'checkout' && !result.isNewUser) {
            // payment_template_detailed's "Complete Payment" button — `pay=1` opens the
            // dashboard's Review & Pay modal straight away (see UserDashboardLayout.tsx).
            destination = `${base}/dashboard?pay=1`;
        } else if (to === 'month2' && !result.isNewUser) {
            // user_month2_ready — opens Month 2 Review & Pay (same stack/pricing, new charge).
            destination = `${base}/dashboard?pay=2`;
        } else if (to === 'day1' && !result.isNewUser) {
            // Delivered-kit CTA — lands on the kit tab so the user can start/mark Day 1.
            destination = `${base}/dashboard?day1=1#kit`;
        } else {
            destination =
                to === 'dashboard' && !result.isNewUser
                    ? `${base}/dashboard`
                    : `${base}/start?from=whatsapp`;
        }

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

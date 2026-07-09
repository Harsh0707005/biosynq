import { prisma } from '@/lib/prisma/db';

// Matches RELEASED_STATES in lib/ipd/generateAndStoreUserReport.ts — the states in which
// the user's report/plan has actually been released to them (not just doctor-approved and
// awaiting admin release).
const RELEASED_IPD_STATES = new Set(['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW', 'PAUSED']);

export type FunnelDestination = 'quiz' | 'blood-test' | 'dashboard' | 'funnel';

/** Which blood-test sub-tab to land on when the resolved stage is 'blood-test'. */
export type BloodTestTab = 'schedule' | 'upload';

export const FUNNEL_DESTINATION_PATHS: Record<FunnelDestination, string> = {
    quiz: '/start?from=whatsapp',
    // Same page website users go through (post-payment/dashboard "Schedule" flow) — the
    // WhatsApp CTA reuses it instead of a separate mock booking page.
    'blood-test': '/funnel/blood-report',
    dashboard: '/dashboard',
    funnel: '/funnel/48h',
};

/**
 * Shared "continue where you left off" resolver for the questionnaire_blood_test1 and
 * schedule_bloodwork CTA buttons — every button routes through this, so whichever one the
 * recipient taps lands them on the correct next step rather than what the button label
 * literally says (e.g. tapping "Schedule Blood Test" after the questionnaire was never
 * finished sends them to the questionnaire first, not the blood-test page).
 */
export async function resolveFunnelDestination(userId: string): Promise<FunnelDestination> {
    const [user, bloodReport, latestIpd] = await Promise.all([
        prisma.user.findUnique({ where: { id: userId }, select: { hasCompletedQuiz: true } }),
        prisma.bloodReport.findFirst({ where: { userId }, select: { id: true } }),
        prisma.iPD.findFirst({ where: { userId }, orderBy: { version: 'desc' }, select: { state: true } }),
    ]);

    if (!user?.hasCompletedQuiz) return 'quiz';
    if (!bloodReport) return 'blood-test';
    if (latestIpd && RELEASED_IPD_STATES.has(latestIpd.state)) return 'dashboard';
    return 'funnel';
}

/** Appends `?tab=schedule|upload` to the blood-test path so it lands directly on step 2 pre-selected; a no-op for every other destination. */
export function withBloodTestTab(path: string, destination: FunnelDestination, tab: BloodTestTab): string {
    return destination === 'blood-test' ? `${path}?tab=${tab}` : path;
}

type UrlButtonComponent = {
    type: 'button';
    sub_type: 'url';
    index: string;
    parameters: Array<{ type: 'text'; text: string }>;
};

/**
 * Builds the two dynamic URL-button components for questionnaire_blood_test1 (index 0
 * "Start Questionnaire", index 1 "Schedule Your Blood Test) — both point at the same
 * magic-link token with `?to=smart`, so the whatsapp-link redirect resolves the actual
 * destination at click time via resolveFunnelDestination.
 */
export function buildSmartCtaButtonComponents(token: string): UrlButtonComponent[] {
    const text = `${token}?to=smart`;
    return [
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text }] },
        { type: 'button', sub_type: 'url', index: '1', parameters: [{ type: 'text', text }] },
    ];
}

/**
 * Builds the two dynamic URL-button components for schedule_bloodwork (index 0 "Schedule
 * Blood Test", index 1 "Upload Blood Test") — same resolveFunnelDestination waterfall as
 * above, but each carries its own `to` value so a 'blood-test' resolution lands on the
 * matching tab (schedule vs upload) instead of the bare selection screen.
 */
export function buildScheduleBloodworkButtonComponents(token: string): UrlButtonComponent[] {
    return [
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: `${token}?to=smart_schedule` }] },
        { type: 'button', sub_type: 'url', index: '1', parameters: [{ type: 'text', text: `${token}?to=smart_upload` }] },
    ];
}

/**
 * Builds the single dynamic URL-button component for sequence_message2_bloodwork2 (index 0
 * "Schedule Blood Test") — its sibling "Know Test" button stays a static QUICK_REPLY and
 * needs no component. Reuses the smart_schedule waterfall so a user who hasn't finished the
 * questionnaire yet gets sent there first instead of straight to the blood-test page.
 */
export function buildScheduleBloodTestButtonComponent(token: string): UrlButtonComponent[] {
    return [{ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: `${token}?to=smart_schedule` }] }];
}

/**
 * Builds the single dynamic URL-button component for sequence_message3_pending_questionnaire
 * (index 0 "Get me started") — runs the generic smart waterfall (`?to=smart`), so a
 * recipient who already finished the questionnaire gets sent straight to the blood-test
 * page / dashboard / funnel page instead of back to the questionnaire.
 */
export function buildStartQuestionnaireButtonComponent(token: string): UrlButtonComponent[] {
    return [{ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: `${token}?to=smart` }] }];
}

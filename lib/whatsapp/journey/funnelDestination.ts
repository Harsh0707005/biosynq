import { prisma } from '@/lib/prisma/db';
import { getPlanBloodStep } from '@/lib/plan/bloodStep';
import { PLAN_THANK_YOU_PATH } from '@/lib/quiz/quizParts';

// Matches RELEASED_STATES in lib/ipd/generateAndStoreUserReport.ts — the states in which
// the user's report/plan has actually been released to them (not just doctor-approved and
// awaiting admin release).
const RELEASED_IPD_STATES = new Set(['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW', 'PAUSED']);

export type FunnelDestination =
    | 'quiz'
    | 'quiz-part2'
    | 'plan'
    | 'plan-thank-you'
    | 'blood-test'
    | 'dashboard'
    | 'funnel';

/** Which blood-test sub-tab to land on when the resolved stage is 'blood-test'. */
export type BloodTestTab = 'schedule' | 'upload';

export const FUNNEL_DESTINATION_PATHS: Record<FunnelDestination, string> = {
    quiz: '/start?from=whatsapp',
    // The second half of the split questionnaire, answered on the order page under the confirmation.
    'quiz-part2': PLAN_THANK_YOU_PATH,
    // The package page: the first half is answered, the payment is not made.
    plan: '/plan',
    // Where a package buyer books or uploads their blood work, and waits for their plan.
    'plan-thank-you': PLAN_THANK_YOU_PATH,
    // Booking and upload live on the order page now; the old funnel pages are gone.
    'blood-test': PLAN_THANK_YOU_PATH,
    dashboard: '/dashboard',
    funnel: PLAN_THANK_YOU_PATH,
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
        prisma.user.findUnique({
            where: { id: userId },
            select: { hasCompletedQuiz: true, hasCompletedQuizPart1: true },
        }),
        prisma.bloodReport.findFirst({ where: { userId }, select: { id: true } }),
        prisma.iPD.findFirst({ where: { userId }, orderBy: { version: 'desc' }, select: { state: true } }),
    ]);

    if (latestIpd && RELEASED_IPD_STATES.has(latestIpd.state)) return 'dashboard';

    // Mid-way through the split questionnaire, where "the questionnaire" is not one thing: the
    // next step depends on whether they have paid and whether their markers are arranged.
    if (!user?.hasCompletedQuiz && user?.hasCompletedQuizPart1) {
        const step = await getPlanBloodStep(userId);
        if (!step.paid) return 'plan';
        return step.ready ? 'quiz-part2' : 'plan-thank-you';
    }

    if (!user?.hasCompletedQuiz) return 'quiz';
    // Finished the questionnaire in the older single-part flow: payment still comes first.
    const step = await getPlanBloodStep(userId);
    if (!step.paid) return 'plan';
    return bloodReport ? 'funnel' : 'blood-test';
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
 * Builds the single dynamic URL-button component for sequence_message2_bloodwork2 (index 1
 * "Schedule Blood Test") — index 0 "Know Test" stays a static QUICK_REPLY and needs no
 * component. Reuses the smart_schedule waterfall so a user who hasn't finished the
 * questionnaire yet gets sent there first instead of straight to the blood-test page.
 */
export function buildScheduleBloodTestButtonComponent(token: string): UrlButtonComponent[] {
    return [{ type: 'button', sub_type: 'url', index: '1', parameters: [{ type: 'text', text: `${token}?to=smart_schedule` }] }];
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

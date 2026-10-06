/**
 * "Your supplement stack is ready" — sent when an admin releases a plan to the person.
 *
 * Goes out alongside the WhatsApp notice. The dashboard only opens at this point, so this is the
 * first time the link works for them.
 */
import { prisma } from '@/lib/prisma/db';
import { sendEmail } from '@/lib/email/resend';
import { appBaseUrl, plainTextSignOff, renderBrandedEmail, escapeHtml } from '@/lib/email/brandedLayout';

function firstName(name?: string | null): string {
    const part = (name || '').trim().split(/\s+/)[0];
    return part || 'there';
}

export async function sendPlanReadyEmail(userId: string): Promise<boolean> {
    try {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { name: true, email: true },
        });
        if (!user?.email?.trim()) {
            console.log(`[planReadyEmail] skip: no email for user ${userId}`);
            return false;
        }

        const name = firstName(user.name);
        const url = `${appBaseUrl()}/dashboard`;
        const intro =
            'Your doctor and nutritionist have finished your plan, and your supplement stack is ready for you to review.';
        const steps = [
            'Open your dashboard and look through the supplements chosen for you.',
            'Confirm them, and tell us where to deliver your kit.',
            'We pack your first month and email you when it ships.',
        ];

        const bodyHtml = `<p style="margin:0 0 12px;font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:#555555;">Your first month is covered by your package, so there is nothing to pay. We only need your confirmation and a delivery address.</p>
<ol style="margin:0;padding:0 0 0 20px;">${steps
            .map(
                (s) =>
                    `<li style="margin:0 0 8px;font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:14px;line-height:1.6;color:#111111;">${escapeHtml(s)}</li>`,
            )
            .join('')}</ol>`;

        await sendEmail({
            to: user.email.trim(),
            subject: 'Your supplement stack is ready — please review it',
            text: [
                `Hi ${name},`,
                '',
                intro,
                '',
                'Your first month is covered by your package, so there is nothing to pay. We only need your confirmation and a delivery address.',
                '',
                ...steps.map((s, i) => `${i + 1}. ${s}`),
                '',
                `Review your plan: ${url}`,
            ].join('\n') + plainTextSignOff(),
            html: renderBrandedEmail({
                eyebrow: 'Your plan is ready',
                headline: `${name}, your supplement stack is ready`,
                intro,
                bodyHtml,
                cta: { label: 'Review my plan', href: url },
            }),
            templateKey: 'plan_ready',
            messageType: 'ipd',
            userId,
        });
        return true;
    } catch (error) {
        console.error('[planReadyEmail] send failed:', error);
        return false;
    }
}

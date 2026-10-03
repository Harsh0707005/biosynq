/**
 * Emails about the marker check on a report someone uploaded themselves.
 *
 * The page tells them the same thing straight away; the email is so they can act on it later,
 * away from the tab, with the missing panels written down.
 */
import { prisma } from '@/lib/prisma/db';
import { sendEmail } from '@/lib/email/resend';
import { appBaseUrl, escapeHtml, plainTextSignOff, renderBrandedEmail } from '@/lib/email/brandedLayout';
import { formatInr, PLAN_BLOOD_PRICE_INR } from '@/lib/plan/pricing';
import type { MissingMarkerGroup } from '@/lib/blood-report/requiredMarkers';
import { PLAN_THANK_YOU_PATH } from '@/lib/quiz/quizParts';

function firstName(name?: string | null): string {
    const part = (name || '').trim().split(/\s+/)[0];
    return part || 'there';
}

async function recipient(userId: string): Promise<{ email: string; name: string | null } | null> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, name: true },
    });
    if (!user?.email?.trim()) return null;
    return { email: user.email.trim(), name: user.name };
}

/**
 * Their report is missing panels. Says which ones, and the two ways forward: a different
 * report, or paying for a home collection.
 */
export async function sendBloodReportMarkersMissingEmail(input: {
    userId: string;
    missing: MissingMarkerGroup[];
    /** True when a report was read but came up short; false when nothing could be read at all. */
    readable: boolean;
}): Promise<boolean> {
    try {
        const user = await recipient(input.userId);
        if (!user) return false;

        const url = `${appBaseUrl()}${PLAN_THANK_YOU_PATH}`;
        const listHtml = input.missing
            .map(
                (m) =>
                    `<li style="margin:0 0 6px;font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:14px;color:#111111;">${escapeHtml(m.label)}</li>`,
            )
            .join('');

        const intro = input.readable
            ? 'We read your report, and a few of the panels we need are not in it.'
            : 'We could not read the file you uploaded, so we could not check it for the panels we need.';

        const bodyHtml = input.readable
            ? `<p style="margin:0 0 12px;font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.7;color:#555555;">Your plan is built on these panels, so we cannot set doses without them.</p>
               <p style="margin:0 0 8px;font-family:'DM Mono',monospace;font-size:10px;text-transform:uppercase;letter-spacing:0.12em;color:#8a8a84;">Not found in your report</p>
               <ul style="margin:0 0 16px;padding:0 0 0 18px;border-top:1px solid #EEEEEE;padding-top:12px;">${listHtml}</ul>
               <p style="margin:0;font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.7;color:#555555;">You can upload a different report that covers them, or add a Thyrocare home collection for ${escapeHtml(formatInr(PLAN_BLOOD_PRICE_INR))} and we will come to you. Both options are on your page.</p>`
            : `<p style="margin:0;font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.7;color:#555555;">Please upload it again as a clear PDF or photo, or add a Thyrocare home collection for ${escapeHtml(formatInr(PLAN_BLOOD_PRICE_INR))} and we will come to you. Both options are on your page.</p>`;

        const textLines = [
            `Hi ${firstName(user.name)},`,
            '',
            intro,
        ];
        if (input.readable && input.missing.length) {
            textLines.push('', 'Not found in your report:');
            for (const m of input.missing) textLines.push(`- ${m.label}`);
        }
        textLines.push(
            '',
            `Upload a different report, or add a Thyrocare home collection for ${formatInr(PLAN_BLOOD_PRICE_INR)}: ${url}`,
        );

        await sendEmail({
            to: user.email,
            subject: input.readable
                ? 'Your blood report is missing a few panels'
                : 'We could not read your blood report',
            text: textLines.join('\n') + plainTextSignOff(),
            html: renderBrandedEmail({
                eyebrow: 'Blood work',
                headline: input.readable
                    ? `${firstName(user.name)}, your report is missing a few panels`
                    : `${firstName(user.name)}, we could not read your report`,
                intro,
                bodyHtml,
                cta: { label: 'Open your page', href: url },
            }),
            templateKey: 'blood_report_markers_missing',
            messageType: 'bloodTest',
            userId: input.userId,
            meta: { missing: input.missing.map((m) => m.key), readable: input.readable },
        });
        return true;
    } catch (error) {
        console.error('[bloodReportCheckEmail] send failed:', error);
        return false;
    }
}
